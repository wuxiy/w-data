package tech.wdata.project;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.http.HttpStatus;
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
class ProjectAdminProtectionPostgresTest {
    private final long tenant = Math.abs(System.nanoTime());
    // wdata_project_permission 的全部权限码，另加 att:project:add 与 att:project:list——
    // projects.create 的 principal.require("att:project:add") 没有这两个入口码会在造数时就 403。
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
    private Principal owner;
    private Principal admin22;
    private Principal admin33;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-admin-protection-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "user", "测试用户", null));
        SchedulerProjectLinks links = new JdbcSchedulerProjectLinks(jdbc);
        ProjectAccess access = new ProjectAccess(jdbc, links);
        roles = new ProjectRoleService(jdbc, access, identity);
        projects = new ProjectService(jdbc, identity, access, roles, links);
        owner = principal(11, tenant, platform);
        admin22 = principal(22, tenant, platform);
        admin33 = principal(33, tenant, platform);
    }

    @AfterEach
    void cleanup() {
        MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenant);
        jdbc.update("DELETE FROM att_project_user_rel WHERE tenant_id=:tenant", args);
        jdbc.update("DELETE FROM att_project WHERE tenant_id=:tenant", args);
    }

    @Test
    void resigningTheOnlyAdminIsRejectedWithConflict() {
        long id = createProjectWithAdmin22();
        // 模拟负责人管理员身份缺失的存量数据：22 成为唯一持有 gly 的成员。
        deleteGlyRow(id, 11);
        assertEquals(Set.of(22L), adminHolders(id));
        ResponseStatusException denied = assertThrows(ResponseStatusException.class,
            () -> inTx(() -> roles.assign(admin22, id, 22, List.of())));
        assertEquals(409, denied.getStatusCode().value());
        assertEquals("至少保留一名项目管理员", denied.getReason());
        assertEquals(1, glyRowsOf(id, 22));
    }

    @Test
    void removingTheOnlyAdminAsSuperAdminIsRejectedWithConflict() {
        long id = createProjectWithAdmin22();
        deleteGlyRow(id, 11);
        assertEquals(Set.of(22L), adminHolders(id));
        Principal superAdmin = new Principal(99, tenant, "wi15super", true, Set.of(), "Bearer test",
            Long.toString(tenant));
        ResponseStatusException denied = assertThrows(ResponseStatusException.class,
            () -> inTx(() -> projects.removeMember(superAdmin, id, 22)));
        assertEquals(409, denied.getStatusCode().value());
        assertEquals("至少保留一名项目管理员", denied.getReason());
        assertEquals(1, glyRowsOf(id, 22));
    }

    @Test
    void concurrentMutualRevocationsSerializeAndAMemberWithoutGrantsIsRejected() throws Exception {
        long id = createProjectWithAdmins22And33();
        lockRace(id, () -> roles.assign(admin22, id, 33, List.of()),
            () -> roles.assign(admin33, id, 22, List.of()),
            403, "没有项目操作权限");
        assertEquals(Set.of(11L, 22L), adminHolders(id));
    }

    @Test
    void concurrentMutualRevocationsKeepTheAdminGuardAgainstADemotedAdmin() throws Exception {
        long id = createProjectWithAdmins22And33();
        String gly = glyRoleId(id);
        String rotator = inTx(() -> roles.create(owner, id, new RoleInput("轮换角色", "rotator", 2, "0",
            null, List.of("att:projectUserRel:edit", "att:project:role:list"))));
        inTx(() -> roles.assign(owner, id, 33, List.of(gly, rotator)));
        // 甲只撤销 33 的 gly（最终角色集为 rotator），乙撤 22 时已不是项目管理员，落到 assign 自己的守卫。
        lockRace(id, () -> roles.assign(admin22, id, 33, List.of(rotator)),
            () -> roles.assign(admin33, id, 22, List.of()),
            403, "只有项目管理员可调整管理员角色");
        assertEquals(Set.of(11L, 22L), adminHolders(id));
    }

    @Test
    void concurrentMutualRevocationsSerializeSymmetricallyForTheReversedOrder() throws Exception {
        long id = createProjectWithAdmins22And33();
        lockRace(id, () -> roles.assign(admin33, id, 22, List.of()),
            () -> roles.assign(admin22, id, 33, List.of()),
            403, "没有项目操作权限");
        assertEquals(Set.of(11L, 33L), adminHolders(id));
    }

    @Test
    void concurrentMutualRemovalsSerializeAndTheRemovedMemberIsRejected() throws Exception {
        long id = createProjectWithAdmins22And33();
        lockRace(id, () -> projects.removeMember(admin22, id, 33),
            () -> projects.removeMember(admin33, id, 22),
            404, "项目不存在或无权访问");
        assertEquals(Set.of(11L, 22L), adminHolders(id));
    }

    @Test
    void aDisabledManagerDoesNotCountAndBlocksResignationUntilReenabled() {
        long id = createProjectWithAdmin22();
        stubUserDisabled(11);
        ResponseStatusException denied = assertThrows(ResponseStatusException.class,
            () -> inTx(() -> roles.assign(admin22, id, 22, List.of())));
        assertEquals(409, denied.getStatusCode().value());
        assertEquals("至少保留一名项目管理员", denied.getReason());
        assertEquals(1, glyRowsOf(id, 22));
        stubUserEnabled(11);
        inTx(() -> roles.assign(admin22, id, 22, List.of()));
        assertEquals(0, glyRowsOf(id, 22));
    }

    @Test
    void aDisabledNonManagerAdminIsStillRemovedByTheOwner() {
        long id = createProjectWithAdmins22And33();
        stubUserDisabled(33);
        inTx(() -> projects.removeMember(owner, id, 33));
        assertEquals(Set.of(11L, 22L), adminHolders(id));
    }

    @Test
    void aDisabledNonManagerAdminIsStillRevokedByTheOwner() {
        long id = createProjectWithAdmins22And33();
        stubUserDisabled(33);
        inTx(() -> roles.assign(owner, id, 33, List.of()));
        assertEquals(Set.of(11L, 22L), adminHolders(id));
    }

    @Test
    void anIdentityOutageDuringTheCheckFailsClosed() {
        long id = createProjectWithAdmin22();
        when(identity.getUser(any(), eq(11L))).thenThrow(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
            "身份服务不可用"));
        ResponseStatusException denied = assertThrows(ResponseStatusException.class,
            () -> inTx(() -> roles.assign(admin22, id, 22, List.of())));
        assertEquals(503, denied.getStatusCode().value());
        assertEquals(1, glyRowsOf(id, 22));
    }

    @Test
    void anOperatorWithoutDirectoryPermissionIsRejectedBeforeAnyIdentityQuery() {
        Set<String> limited = Set.of("att:projectUserRel:edit", "att:project:role:list", "att:projectUserRel:remove");
        Principal operator22 = principal(22, tenant, limited);
        long id = createProjectWithAdmins22And33();
        // 造数阶段 projects.create 与 addMember 已调用过 mock；记下基线，判定路径不得再新增调用。
        int fixtureInvocations = mockingDetails(identity).getInvocations().size();
        ResponseStatusException resigned = assertThrows(ResponseStatusException.class,
            () -> inTx(() -> roles.assign(operator22, id, 22, List.of())));
        assertEquals(403, resigned.getStatusCode().value());
        assertEquals("当前账号没有人员目录权限，不能撤销或移除项目管理员", resigned.getReason());
        assertEquals(1, glyRowsOf(id, 22));
        ResponseStatusException removed = assertThrows(ResponseStatusException.class,
            () -> inTx(() -> projects.removeMember(operator22, id, 33)));
        assertEquals(403, removed.getStatusCode().value());
        assertEquals("当前账号没有人员目录权限，不能撤销或移除项目管理员", removed.getReason());
        assertEquals(1, glyRowsOf(id, 33));
        // 前两步都被拒绝、不改任何行；删掉负责人 11 与成员 33 的角色行后 22 成为唯一持有者——
        // 没有其他管理员可核验时不再做目录权限校验，也不查询身份服务，直接 409。
        deleteGlyRow(id, 11);
        deleteGlyRow(id, 33);
        ResponseStatusException last = assertThrows(ResponseStatusException.class,
            () -> inTx(() -> roles.assign(operator22, id, 22, List.of())));
        assertEquals(409, last.getStatusCode().value());
        assertEquals("至少保留一名项目管理员", last.getReason());
        assertEquals(fixtureInvocations, mockingDetails(identity).getInvocations().size());
    }

    private void stubUserDisabled(long userId) {
        when(identity.getUser(any(), eq(userId))).thenThrow(new ResponseStatusException(HttpStatus.BAD_REQUEST,
            "用户不存在或已停用"));
    }

    private void stubUserEnabled(long userId) {
        when(identity.getUser(any(), eq(userId))).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "user", "测试用户", null));
    }

    /** 甲先在事务里完成写操作并持锁不放，乙随后在项目行锁上等待；轮询到锁等待后放行甲提交。 */
    private void lockRace(long id, Runnable firstAction, Runnable secondAction, int expectedSecondStatus,
        String expectedSecondReason) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> inTx(() -> {
                firstAction.run();
                done.countDown();
                try {
                    if (!release.await(10, TimeUnit.SECONDS)) throw new AssertionError("release timeout");
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    throw new AssertionError(ex);
                }
            }));
            assertTrue(done.await(10, TimeUnit.SECONDS));
            Future<?> second = pool.submit(() -> inTx(secondAction));
            waitForLockWait();
            release.countDown();
            first.get(10, TimeUnit.SECONDS);
            ExecutionException denied = assertThrows(ExecutionException.class, () -> second.get(10, TimeUnit.SECONDS));
            assertInstanceOf(ResponseStatusException.class, denied.getCause());
            ResponseStatusException ex = (ResponseStatusException) denied.getCause();
            assertEquals(expectedSecondStatus, ex.getStatusCode().value());
            assertEquals(expectedSecondReason, ex.getReason());
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }

    /** 轮询只认本测试类的应用名，不与 wdata-role-concurrency-test 的连接混淆。 */
    private void waitForLockWait() {
        assertTimeoutPreemptively(Duration.ofSeconds(10), () -> {
            while (true) {
                Long waiting = jdbc.getJdbcTemplate().queryForObject(
                    "SELECT count(*) FROM pg_stat_activity WHERE application_name='wdata-admin-protection-test' "
                        + "AND wait_event_type='Lock' AND pid<>pg_backend_pid()", Long.class);
                if (waiting != null && waiting > 0) return;
                Thread.sleep(30);
            }
        });
    }

    private long createProjectAsOwner() {
        return Long.parseLong(inTx(() -> projects.create(owner,
            new ProjectInput("管理员保护", "11", null, "1", null))));
    }

    private void grantGly(long id, long userId) {
        inTx(() -> projects.addMember(owner, id, userId));
        inTx(() -> roles.assign(owner, id, userId, List.of(glyRoleId(id))));
    }

    private long createProjectWithAdmin22() {
        long id = createProjectAsOwner();
        grantGly(id, 22);
        return id;
    }

    private long createProjectWithAdmins22And33() {
        long id = createProjectAsOwner();
        grantGly(id, 22);
        grantGly(id, 33);
        return id;
    }

    private String glyRoleId(long id) {
        return jdbc.queryForObject("SELECT id::text FROM wdata_project_role WHERE tenant_id=:tenant "
            + "AND project_id=:project AND code='gly'",
            new MapSqlParameterSource("tenant", tenant).addValue("project", id), String.class);
    }

    /** 直接删除某用户的 gly 成员角色行（本地数据造数用，模拟负责人管理员身份缺失）。 */
    private void deleteGlyRow(long id, long userId) {
        jdbc.update("DELETE FROM wdata_project_member_role WHERE tenant_id=:tenant AND project_id=:project "
            + "AND role_id=:role AND member_id=(SELECT id FROM att_project_user_rel WHERE tenant_id=:tenant "
            + "AND project_id=:project AND user_id=:member AND del_flag='0')",
            new MapSqlParameterSource("tenant", tenant).addValue("project", id)
                .addValue("role", Long.parseLong(glyRoleId(id))).addValue("member", userId));
    }

    /** 持有启用的 gly 角色、成员关系有效的本地管理员编号集合（修复前 adminCount 的连接条件）。 */
    private Set<Long> adminHolders(long id) {
        return Set.copyOf(jdbc.queryForList("SELECT DISTINCT m.user_id FROM wdata_project_member_role mr "
            + "JOIN wdata_project_role r ON r.tenant_id=mr.tenant_id AND r.project_id=mr.project_id "
            + "AND r.id=mr.role_id AND r.code='gly' AND r.status='0' "
            + "JOIN att_project_user_rel m ON m.tenant_id=mr.tenant_id AND m.project_id=mr.project_id "
            + "AND m.id=mr.member_id AND m.valid_flag='1' AND m.del_flag='0' "
            + "WHERE mr.tenant_id=:tenant AND mr.project_id=:project",
            new MapSqlParameterSource("tenant", tenant).addValue("project", id), Long.class));
    }

    /** 某用户当前持有的 gly 成员角色行数。 */
    private long glyRowsOf(long id, long userId) {
        Long count = jdbc.queryForObject("SELECT count(*) FROM wdata_project_member_role mr "
            + "JOIN wdata_project_role r ON r.tenant_id=mr.tenant_id AND r.project_id=mr.project_id "
            + "AND r.id=mr.role_id AND r.code='gly' "
            + "JOIN att_project_user_rel m ON m.tenant_id=mr.tenant_id AND m.project_id=mr.project_id "
            + "AND m.id=mr.member_id AND m.user_id=:member "
            + "WHERE mr.tenant_id=:tenant AND mr.project_id=:project",
            new MapSqlParameterSource("tenant", tenant).addValue("project", id)
                .addValue("member", userId), Long.class);
        return count == null ? 0 : count;
    }

    private <T> T inTx(java.util.function.Supplier<T> action) {
        return tx.execute(status -> action.get());
    }

    private void inTx(Runnable action) {
        tx.executeWithoutResult(status -> action.run());
    }

    private static Principal principal(long user, long tenant, Set<String> permissions) {
        return new Principal(user, tenant, "tester", false, permissions, "Bearer test",
            Long.toString(tenant));
    }
}
