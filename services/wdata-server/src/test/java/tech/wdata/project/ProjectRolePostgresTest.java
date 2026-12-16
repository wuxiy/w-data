package tech.wdata.project;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.*;

import java.time.Duration;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DataAccessException;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectModels.RoleInput;
import tech.wdata.scheduler.JdbcSchedulerProjectLinks;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ProjectRolePostgresTest {
    private final long tenant = Math.abs(System.nanoTime());
    private final Set<String> platform = Set.of("att:project:add", "att:project:list",
        "att:project:query", "att:project:edit", "att:project:remove", "att:projectUserRel:list",
        "att:project:project:add", "att:projectUserRel:edit", "att:projectUserRel:remove",
        "att:project:role:list", "att:project:role:query", "att:project:role:add",
        "att:project:role:edit", "att:project:role:remove", "da:dataSource:query", "da:dataSource:assign");
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate tx;
    private ProjectService projects;
    private ProjectRoleService roles;
    private IdentityClient identity;
    private ProjectAccess access;
    private Principal owner;
    private Principal member;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-role-concurrency-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "user", "测试用户", null));
        SchedulerProjectLinks links = new JdbcSchedulerProjectLinks(jdbc);
        access = new ProjectAccess(jdbc, links);
        roles = new ProjectRoleService(jdbc, access, identity);
        projects = new ProjectService(jdbc, identity, access, roles, links);
        owner = principal(11, tenant, platform);
        member = principal(22, tenant, platform);
    }

    @AfterEach
    void cleanup() {
        MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenant);
        jdbc.update("DELETE FROM att_project_user_rel WHERE tenant_id=:tenant", args);
        jdbc.update("DELETE FROM att_project WHERE tenant_id=:tenant", args);
    }

    @Test
    void rolesEnforceProjectAndPlatformPermissionsAndRemovalClearsGrants() {
        long id = createProject();
        assertEquals("gly", projects.members(owner, id).get(0).roles().get(0).code());
        inTx(() -> projects.addMember(owner, id, 22));
        assertEquals(403, status(() -> projects.get(member, id)));

        long read = Long.parseLong(inTx(() -> roles.create(owner, id, new RoleInput(
            "查看人员", "viewer", 2, "0", null, List.of("att:project:query")))));
        inTx(() -> roles.assign(owner, id, 22, List.of(Long.toString(read))));
        assertEquals(Long.toString(id), projects.get(member, id).id());
        assertEquals(0, projects.list(principal(22, tenant, Set.of("att:project:list")),
            null, null, 1, 10, false).total());
        assertEquals(List.of("att:project:query"), projects.list(member, null, null, 1, 10, false)
            .list().get(0).permissions());
        assertEquals(403, status(() -> projects.get(principal(22, tenant, Set.of()), id)));
        assertEquals(403, status(() -> inTx(() -> projects.changeStatus(member, id, "0"))));
        assertEquals(409, status(() -> inTx(() -> roles.delete(owner, id, read))));
        inTx(() -> roles.assign(owner, id, 22, List.of()));
        assertEquals(403, status(() -> projects.get(member, id)));
        inTx(() -> projects.removeMember(owner, id, 22));
        inTx(() -> projects.addMember(owner, id, 22));
        assertTrue(projects.members(owner, id).stream().filter(m -> m.userId().equals("22"))
            .findFirst().orElseThrow().roles().isEmpty());
        assertEquals(403, status(() -> projects.get(member, id)));
        assertEquals(409, status(() -> inTx(() -> roles.assign(owner, id, 11, List.of()))));
    }

    @Test
    void crossTenantAndCrossProjectRolesAreRejectedWithoutPrivilegeEscalation() {
        long first = createProject();
        long second = createProject();
        inTx(() -> projects.addMember(owner, first, 22));
        long otherRole = Long.parseLong(inTx(() -> roles.create(owner, second, new RoleInput(
            "其他项目角色", "other", 2, "0", null, List.of("att:project:query")))));
        assertEquals(400, status(() -> inTx(() -> roles.assign(owner, first, 22,
            List.of(Long.toString(otherRole))))));
        assertEquals(404, status(() -> projects.get(principal(22, tenant + 1, platform), first)));
        Long memberId = jdbc.queryForObject("SELECT id FROM att_project_user_rel WHERE tenant_id=:t "
            + "AND project_id=:p AND user_id=22 AND del_flag='0'",
            new MapSqlParameterSource("t", tenant).addValue("p", first), Long.class);
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
            "INSERT INTO wdata_project_member_role(tenant_id,project_id,member_id,role_id) "
                + "VALUES(:t,:p,:m,:r)", new MapSqlParameterSource("t", tenant)
                .addValue("p", first).addValue("m", memberId).addValue("r", otherRole)));

        long limited = Long.parseLong(inTx(() -> roles.create(owner, first, new RoleInput(
            "角色创建者", "creator", 3, "0", null, List.of("att:project:role:add")))));
        inTx(() -> roles.assign(owner, first, 22, List.of(Long.toString(limited))));
        assertEquals(403, status(() -> inTx(() -> roles.create(member, first,
            new RoleInput("越权角色", "escalate", 4, "0", null, List.of("att:project:edit"))))));
    }

    @Test
    void waitingMutationRechecksAuthorizationAfterRevocationCommits() throws Exception {
        long id = createProject();
        inTx(() -> projects.addMember(owner, id, 22));
        long editor = Long.parseLong(inTx(() -> roles.create(owner, id, new RoleInput(
            "编辑者", "editor", 2, "0", null, List.of("att:project:edit")))));
        inTx(() -> roles.assign(owner, id, 22, List.of(Long.toString(editor))));
        CountDownLatch revoked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> inTx(() -> {
                roles.assign(owner, id, 22, List.of());
                revoked.countDown();
                try {
                    if (!release.await(10, TimeUnit.SECONDS)) throw new AssertionError("release timeout");
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    throw new AssertionError(ex);
                }
            }));
            assertTrue(revoked.await(10, TimeUnit.SECONDS));
            Future<?> second = pool.submit(() -> inTx(() -> projects.changeStatus(member, id, "0")));
            assertTimeoutPreemptively(Duration.ofSeconds(10), () -> {
                while (true) {
                    Long waiting = jdbc.getJdbcTemplate().queryForObject(
                        "SELECT count(*) FROM pg_stat_activity WHERE application_name='wdata-role-concurrency-test' "
                            + "AND wait_event_type='Lock' AND pid<>pg_backend_pid()", Long.class);
                    if (waiting != null && waiting > 0) return;
                    Thread.sleep(30);
                }
            });
            release.countDown();
            first.get(10, TimeUnit.SECONDS);
            ExecutionException denied = assertThrows(ExecutionException.class, () -> second.get(10, TimeUnit.SECONDS));
            assertInstanceOf(ResponseStatusException.class, denied.getCause());
            assertEquals(403, ((ResponseStatusException) denied.getCause()).getStatusCode().value());
            assertEquals("1", projects.get(owner, id).validFlag());
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }

    @Test
    void roleInitializationFailureRollsBackProjectAndMembership() {
        ProjectRoleService failing = mock(ProjectRoleService.class);
        doThrow(new IllegalStateException("synthetic failure")).when(failing).initialize(any(), anyLong(), anyLong());
        ProjectService broken = new ProjectService(jdbc, identity, access, failing,
            new JdbcSchedulerProjectLinks(jdbc));
        assertThrows(IllegalStateException.class, () -> inTx(() -> broken.create(owner,
            new ProjectInput("回滚测试", "11", null, "1", null))));
        Long count = jdbc.queryForObject("SELECT count(*) FROM att_project WHERE tenant_id=:t",
            new MapSqlParameterSource("t", tenant), Long.class);
        assertEquals(0L, count);
    }

    @Test
    void rollbackAfterTheLinkRowIsOpenedDiscardsTheProjectAndTheLinkRow() {
        AtomicReference<String> created = new AtomicReference<>();
        tx.executeWithoutResult(status -> {
            created.set(projects.create(owner, new ProjectInput("回滚证明", "11", null, "1", null)));
            status.setRollbackOnly();
        });
        MapSqlParameterSource args = new MapSqlParameterSource("t", tenant)
            .addValue("id", Long.parseLong(created.get()));
        assertEquals(0L, jdbc.queryForObject("SELECT count(*) FROM att_project WHERE tenant_id=:t AND id=:id",
            args, Long.class));
        assertEquals(0L, jdbc.queryForObject("SELECT count(*) FROM wdata_scheduler_project "
            + "WHERE tenant_id=:t AND project_id=:id", args, Long.class));
    }

    @Test
    void changingManagerCannotGrantPermissionsTheActorLacks() {
        long id = createProject();
        Principal limitedOwner = principal(11, tenant, Set.of("att:project:edit"));
        assertEquals(403, status(() -> inTx(() -> projects.update(limitedOwner, id,
            new ProjectInput("权限测试", "22", null, "1", null)))));
        assertEquals("11", projects.get(owner, id).managerId());

        inTx(() -> projects.update(owner, id, new ProjectInput("权限测试", "22", null, "1", null)));
        assertEquals("22", projects.get(owner, id).managerId());
        assertEquals("gly", projects.members(owner, id).stream().filter(m -> m.userId().equals("22"))
            .findFirst().orElseThrow().roles().get(0).code());
    }

    @Test
    void rolePermissionDetailsRequireRoleQueryPermission() {
        long id = createProject();
        Principal listOnly = principal(11, tenant, Set.of("att:project:role:list", "att:project:role:edit"));
        assertTrue(roles.list(listOnly, id).stream().allMatch(role -> role.permissions().isEmpty()));
        long editable = Long.parseLong(inTx(() -> roles.create(owner, id, new RoleInput(
            "可编辑角色", "editable", 2, "0", null, List.of("att:project:query")))));
        assertEquals(403, status(() -> inTx(() -> roles.update(listOnly, id, editable,
            new RoleInput("可编辑角色", "editable", 2, "0", null, List.of())))));
    }

    @Test
    void upgradeRejectsAnExistingProjectWithoutItsLocalManagerGrant() throws Exception {
        long id = createProject();
        String audit = new ClassPathResource("db/migration/004-project-admin-audit.sql")
            .getContentAsString(StandardCharsets.UTF_8);
        jdbc.getJdbcTemplate().execute(audit);
        jdbc.update("DELETE FROM wdata_project_member_role WHERE tenant_id=:t AND project_id=:p",
            new MapSqlParameterSource("t", tenant).addValue("p", id));
        assertThrows(DataAccessException.class, () -> jdbc.getJdbcTemplate().execute(audit));
    }

    @Test
    void onlyProjectAdministratorsCanRequestAQueryOnlySchedulerRecheck() {
        long id = createProject();
        inTx(() -> projects.addMember(owner, id, 22));
        long editor = Long.parseLong(inTx(() -> roles.create(owner, id, new RoleInput(
            "项目编辑", "project_editor", 2, "0", null,
            List.of("att:project:query", "att:project:edit")))));
        inTx(() -> roles.assign(owner, id, 22, List.of(Long.toString(editor))));
        UUID attempt = UUID.randomUUID();
        jdbc.update("UPDATE wdata_scheduler_project SET status='FAILED',target_id='test-ds',"
            + "attempt_id=:attempt,reason='NAME_OR_MARKER_CONFLICT',checked_at=CURRENT_TIMESTAMP "
            + "WHERE tenant_id=:t AND project_id=:p", new MapSqlParameterSource("t", tenant)
                .addValue("p", id).addValue("attempt", attempt));
        assertFalse(projects.get(member, id).schedulerCanRecheck());
        assertEquals(403, status(() -> inTx(() -> projects.requestSchedulerRecheck(member, id))));
        assertTrue(projects.get(owner, id).schedulerCanRecheck());
        inTx(() -> projects.requestSchedulerRecheck(owner, id));
        var result = jdbc.queryForMap("SELECT status,attempt_id,reason,checked_at "
            + "FROM wdata_scheduler_project WHERE tenant_id=:t AND project_id=:p",
            new MapSqlParameterSource("t", tenant).addValue("p", id));
        assertEquals("UNKNOWN", result.get("status"));
        assertEquals(attempt, result.get("attempt_id"));
        assertNull(result.get("reason"));
        assertNull(result.get("checked_at"));
    }

    private long createProject() {
        return Long.parseLong(inTx(() -> projects.create(owner,
            new ProjectInput("权限测试", "11", null, "1", null))));
    }

    private <T> T inTx(java.util.function.Supplier<T> action) {
        return tx.execute(status -> action.get());
    }

    private void inTx(Runnable action) {
        tx.executeWithoutResult(status -> action.run());
    }

    private static int status(Runnable action) {
        return assertThrows(ResponseStatusException.class, action::run).getStatusCode().value();
    }

    private static Principal principal(long user, long tenant, Set<String> permissions) {
        return new Principal(user, tenant, "tester", false, permissions, "Bearer test", Long.toString(tenant));
    }
}
