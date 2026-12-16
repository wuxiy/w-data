package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.result.MockMvcResultMatchers;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.project.ApiExceptionHandler;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectRoleService;
import tech.wdata.project.ProjectService;
import tech.wdata.scheduler.JdbcSchedulerProjectLinks;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** Batch delete contract and association protection on a real PostgreSQL. */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class DatasourceBatchDeletePostgresTest {
    private static final String PASSWORD = "synthetic-batch-delete-password";
    private static final String UNASSIGN = "请先取消数据源的项目分配";
    private static final String NOT_FOUND = "数据源不存在或无权访问";
    private static final String INVALID = "数据源编号无效";
    /** Parses as a long, so it reaches the lookup and is far beyond anything a sequence hands out. */
    private static final long ABSENT = Long.MAX_VALUE;
    private static final Set<String> PLATFORM = Set.of(
        "att:project:add", "att:project:query", "att:project:remove",
        "att:project:project:add", "att:projectUserRel:edit", "att:project:role:list",
        "att:project:role:add", "da:dataSource:list", "da:dataSource:query", "da:dataSource:add",
        "da:dataSource:edit", "da:dataSource:remove", "da:dataSource:test", "da:dataSource:assign");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private PausingJdbc jdbc;
    private TransactionTemplate transactions;
    private ProjectService projects;
    private DatasourceService service;
    private Principal owner;
    private Principal other;
    private Principal admin;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-datasource-batch-delete-test";
        DriverManagerDataSource db = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new PausingJdbc(db);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(db));
        SchedulerProjectLinks links = new JdbcSchedulerProjectLinks(jdbc);
        ProjectAccess access = new ProjectAccess(jdbc, links);
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        projects = new ProjectService(jdbc, identity, access, new ProjectRoleService(jdbc, access, identity), links);
        DatasourceSecrets secrets = new DatasourceSecrets(Base64.getEncoder().encodeToString(
            "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8)));
        service = new DatasourceService(jdbc, transactions, access, secrets, mock(PgDatasourceConnector.class),
            mock(DorisDatasourceConnector.class));
        owner = principal(11, tenant, PLATFORM);
        other = principal(22, tenant, PLATFORM);
        admin = new Principal(33, tenant, "test-admin", true, Set.of(), "Bearer test", Long.toString(tenant));
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource args = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        jdbc.update("DELETE FROM da_datasource WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM att_project_user_rel WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM att_project WHERE tenant_id IN (:tenants)", args);
    }

    @Test
    void batchDeleteSoftDeletesEverySourceAndRemovesEveryCiphertext() {
        String first = service.create(owner, pg("批量甲", "batch-a.example"));
        String second = service.create(owner, doris("批量乙", "batch-b.example"));
        String third = service.create(owner, pg("批量丙", "batch-c.example"));
        List<Long> targets = List.of(Long.parseLong(first), Long.parseLong(second), Long.parseLong(third));
        for (long id : targets) setUpdateTime(id, Instant.parse("2026-01-01T00:00:00Z"));
        List<Alive> before = targets.stream().map(this::alive).toList();

        // Repeated ids collapse: every source is deleted exactly once.
        assertDoesNotThrow(() -> service.delete(owner, third + "," + first + "," + first + "," + second));

        for (int index = 0; index < targets.size(); index++) {
            long id = targets.get(index);
            Map<String, Object> row = row(id);
            assertEquals("1", row.get("del_flag"), "source " + id + " must be soft-deleted");
            assertEquals("test-user", row.get("update_by"));
            assertEquals(11L, row.get("updater_id"));
            assertEquals(before.get(index).version() + 1, row.get("version"));
            Timestamp updated = (Timestamp) row.get("update_time");
            assertTrue(updated.toInstant().isAfter(Instant.parse("2026-01-01T00:00:00Z")));
            assertTrue(updated.toInstant().isAfter(((Timestamp) row.get("create_time")).toInstant()));
            assertEquals(0, secretCount(id), "ciphertext of source " + id + " must be removed");
            assertEquals(404, statusCode(() -> service.get(owner, id)));
        }
        assertEquals(0L, count("SELECT count(*) FROM wdata_datasource_secret WHERE tenant_id=:tenant"));
        assertEquals(0, service.list(owner, null, null, 1, 10).total());

        // The names and connections are free again.
        assertNotEquals(first, service.create(owner, pg("批量甲", "batch-a.example")));
        assertNotEquals(second, service.create(owner, doris("批量乙", "batch-b.example")));
        assertNotEquals(third, service.create(owner, pg("批量丙", "batch-c.example")));
    }

    @Test
    void assignedSourceRejectsTheWholeBatchAndNamesOnlyThisTenantsAssignedSources() {
        long project = createProject(owner);
        List<String> assignedIds = new ArrayList<>();
        for (int index = 1; index <= 7; index++) {
            assignedIds.add(service.create(owner, pg("批量已分配" + index, "batch-assigned-" + index + ".example", project)));
        }
        String free = service.create(owner, pg("批量未分配", "batch-free.example"));
        long freeId = Long.parseLong(free);
        Alive freeBefore = alive(freeId);
        List<Alive> assignedBefore = assignedIds.stream().map(Long::parseLong).map(this::alive).toList();
        Principal foreign = principal(11, tenant + 1, PLATFORM);
        String foreignAssigned = service.create(foreign,
            pg("跨租户已分配", "batch-foreign.example", createProject(foreign)));
        String removed = service.create(owner, pg("批量已删除", "batch-removed.example"));
        service.delete(owner, removed);

        // Names follow ascending id order and only this tenant's assigned sources in the batch are named.
        assertEquals(UNASSIGN + "：批量已分配1、批量已分配7", reason(() -> service.delete(owner,
            assignedIds.get(6) + "," + free + "," + assignedIds.get(0))));
        assertEquals(UNASSIGN + "：批量已分配1、批量已分配2、批量已分配3、批量已分配4、批量已分配5等 7 个",
            reason(() -> service.delete(owner, String.join(",", assignedIds))));
        assertEquals(UNASSIGN + "：批量已分配1、批量已分配2、批量已分配3、批量已分配4、批量已分配5",
            reason(() -> service.delete(owner, String.join(",", assignedIds.subList(0, 5)))));
        assertEquals(UNASSIGN + "：批量已分配1", reason(() -> service.delete(owner,
            ABSENT + "," + foreignAssigned + "," + removed + "," + assignedIds.get(0))));

        // A single requested id, also when repeated, keeps the message without names.
        assertEquals(409, statusCode(() -> service.delete(owner, assignedIds.get(0))));
        assertEquals(UNASSIGN, reason(() -> service.delete(owner, assignedIds.get(0) + "," + assignedIds.get(0))));

        for (int index = 0; index < assignedIds.size(); index++) {
            assertUntouched(Long.parseLong(assignedIds.get(index)), assignedBefore.get(index));
        }
        assertUntouched(freeId, freeBefore);
    }

    @Test
    void missingForeignOrDeletedSourceRejectsTheWholeBatch() {
        long project = createProject(owner);
        String assigned = service.create(owner, pg("缺失已分配", "batch-missing-assigned.example", project));
        String pgId = service.create(owner, pg("缺失PG", "batch-missing-pg.example"));
        String dorisId = service.create(owner, doris("缺失Doris", "batch-missing-doris.example"));
        Principal foreign = principal(11, tenant + 1, PLATFORM);
        String foreignSource = service.create(foreign, pg("跨租户未分配", "batch-missing-foreign.example"));
        String removed = service.create(owner, pg("缺失已删除", "batch-missing-removed.example"));
        service.delete(owner, removed);
        List<String> kept = List.of(pgId, dorisId, assigned);
        List<Alive> before = kept.stream().map(Long::parseLong).map(this::alive).toList();

        // The assignment check runs first, then existence, so an assigned source still reports 409.
        assertEquals(409, statusCode(() -> service.delete(owner, assigned + "," + ABSENT)));
        for (String missing : List.of(Long.toString(ABSENT), foreignSource, removed)) {
            ResponseStatusException rejected = assertThrows(ResponseStatusException.class,
                () -> service.delete(owner, pgId + "," + missing + "," + dorisId));
            assertEquals(404, rejected.getStatusCode().value(), "expected 404 for " + missing);
            assertEquals(NOT_FOUND, rejected.getReason());
        }
        assertEquals(404, statusCode(() -> service.delete(foreign, pgId + "," + dorisId)));
        for (int index = 0; index < kept.size(); index++) {
            assertUntouched(Long.parseLong(kept.get(index)), before.get(index));
        }

        assertDoesNotThrow(() -> service.delete(owner, dorisId + "," + pgId));
        assertEquals(404, statusCode(() -> service.delete(owner, pgId)));
        assertEquals(404, statusCode(() -> service.delete(owner, pgId + "," + dorisId)));
        assertEquals("0", row(Long.parseLong(assigned)).get("del_flag"));
    }

    @Test
    void unassignedSourceCreatedBySomeoneElseIsDeletedOnlyByItsCreatorOrSuperAdmin() {
        String theirs = service.create(other, pg("他人未分配", "batch-theirs.example"));
        String mine = service.create(owner, pg("自己未分配", "batch-mine.example"));
        long theirsId = Long.parseLong(theirs);
        long mineId = Long.parseLong(mine);
        Alive theirsBefore = alive(theirsId);
        Alive mineBefore = alive(mineId);

        ResponseStatusException rejected = assertThrows(ResponseStatusException.class,
            () -> service.delete(owner, mine + "," + theirs));
        assertEquals(403, rejected.getStatusCode().value());
        assertEquals("未分配的数据源仅允许创建者管理", rejected.getReason());
        // Existence is checked before ownership.
        assertEquals(404, statusCode(() -> service.delete(owner, theirs + "," + ABSENT)));
        assertUntouched(mineId, mineBefore);
        assertUntouched(theirsId, theirsBefore);

        assertDoesNotThrow(() -> service.delete(admin, mine + "," + theirs));
        for (long id : List.of(mineId, theirsId)) {
            Map<String, Object> row = row(id);
            assertEquals("1", row.get("del_flag"));
            assertEquals("test-admin", row.get("update_by"));
            assertEquals(33L, row.get("updater_id"));
            assertEquals(0, secretCount(id));
        }
    }

    @Test
    void removePermissionIsCheckedBeforeTheIdString() {
        Set<String> withoutRemove = new HashSet<>(PLATFORM);
        withoutRemove.remove("da:dataSource:remove");
        Principal noRemove = principal(11, tenant, withoutRemove);
        String source = service.create(owner, pg("无删除权限", "batch-no-remove.example"));
        long id = Long.parseLong(source);
        Alive before = alive(id);

        for (String ids : List.of("abc", "0", "1,,2", source, source + ",999")) {
            ResponseStatusException rejected = assertThrows(ResponseStatusException.class,
                () -> service.delete(noRemove, ids));
            assertEquals(403, rejected.getStatusCode().value(), "expected 403 for ids=" + ids);
            assertEquals("没有操作权限", rejected.getReason());
        }
        assertEquals(403, statusCode(() -> service.delete(noRemove, 0L)));
        assertEquals(403, statusCode(() -> service.delete(noRemove, -1L)));
        assertUntouched(id, before);
    }

    @Test
    void invalidIdStringsReturn400AndOneHundredPartsIsTheUpperBound() {
        String source = service.create(owner, pg("非法编号串", "batch-invalid.example"));
        long id = Long.parseLong(source);
        Alive before = alive(id);
        List<String> invalid = List.of(
            "abc",
            "0",
            "-1",
            "01",
            "+1",
            " 1",
            "1 ",
            "1,",
            ",1",
            "1,,2",
            "1, 2",
            " 1,2",
            "1,02",
            "1.0",
            "0x1",
            "a,b",
            "１",
            "9223372036854775808",
            "99999999999999999999",
            "1,9223372036854775808",
            String.join(",", Collections.nCopies(101, source)),
            String.join(",", Collections.nCopies(100, source)) + "," + ABSENT);
        for (String ids : invalid) {
            ResponseStatusException rejected = assertThrows(ResponseStatusException.class,
                () -> service.delete(owner, ids));
            assertEquals(400, rejected.getStatusCode().value(), "expected 400 for ids=" + ids);
            assertEquals(INVALID, rejected.getReason());
        }
        assertEquals(400, statusCode(() -> service.delete(owner, "")));
        assertEquals(400, statusCode(() -> service.delete(owner, 0L)));
        assertEquals(400, statusCode(() -> service.delete(owner, -1L)));
        assertUntouched(id, before);

        // The largest parsable id is a lookup, not a validation error.
        assertEquals(404, statusCode(() -> service.delete(owner, Long.toString(ABSENT))));
        assertUntouched(id, before);

        // One hundred raw parts is the limit and repeated ids collapse into one delete.
        assertDoesNotThrow(() -> service.delete(owner, String.join(",", Collections.nCopies(100, source))));
        assertEquals("1", row(id).get("del_flag"));
        assertEquals(before.version() + 1, row(id).get("version"));
        assertEquals(0, secretCount(id));
    }

    @Test
    void assignmentAddedAfterTheFirstSnapshotIsCaughtAfterLocking() throws Exception {
        long project = createProject(owner);
        long guarded = Long.parseLong(service.create(owner, pg("锁后复核", "batch-recheck.example")));
        long batchMate = Long.parseLong(service.create(owner, pg("锁后复核同伴", "batch-recheck-mate.example")));
        Alive guardedBefore = alive(guarded);
        Alive mateBefore = alive(batchMate);
        ExecutorService executor = Executors.newSingleThreadExecutor();
        // The concurrent assignment raises the version itself, so compare against the state it leaves behind.
        Alive afterAssignment;
        try {
            Future<ResponseStatusException> future = executor.submit(() -> {
                jdbc.pauseAfterAssignmentRead();
                return assertThrows(ResponseStatusException.class, () -> service.delete(owner, guarded + "," + batchMate));
            });
            assertTrue(jdbc.read.await(10, TimeUnit.SECONDS), "delete did not read its assignment snapshot");
            // The delete transaction holds no lock yet, so the assignment commits before the source rows are locked.
            service.update(owner, guarded, assigned(guarded, pg("锁后复核", "batch-recheck.example"), project));
            afterAssignment = alive(guarded);
            assertEquals(guardedBefore.version() + 1, afterAssignment.version());
            jdbc.resume.countDown();
            ResponseStatusException rejected = future.get(10, TimeUnit.SECONDS);
            assertEquals(409, rejected.getStatusCode().value());
            assertEquals("项目分配已变化，请刷新后重试", rejected.getReason());
        } finally {
            jdbc.resume.countDown();
            executor.shutdownNow();
        }
        assertUntouched(guarded, afterAssignment);
        assertUntouched(batchMate, mateBefore);
        assertEquals(List.of(Long.toString(project)), service.get(owner, guarded).projectIds());
    }

    @Test
    void controllerPassesTheCommaJoinedIdsAndWrapsEveryOutcomeInResult() throws Exception {
        long project = createProject(owner);
        String assignedId = service.create(owner, pg("控制器已分配", "batch-mvc-assigned.example", project));
        String theirs = service.create(other, pg("控制器他人", "batch-mvc-theirs.example"));
        String pgId = service.create(owner, pg("控制器PG", "batch-mvc-pg.example"));
        String dorisId = service.create(owner, doris("控制器Doris", "batch-mvc-doris.example"));
        Set<String> withoutRemove = new HashSet<>(PLATFORM);
        withoutRemove.remove("da:dataSource:remove");
        Principal noRemove = principal(11, tenant, withoutRemove);
        DatasourceService spied = spy(service);
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new DatasourceController(spied))
            .setControllerAdvice(new ApiExceptionHandler()).build();

        // The raw path variable reaches the service untouched, and a rejection is still a Result envelope.
        mvc.perform(delete("/wdata/datasources/{ids}", "1,2").requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isNotFound())
            .andExpect(jsonPath("$.success").value(false))
            .andExpect(jsonPath("$.code").value("404"))
            .andExpect(jsonPath("$.msg").value(NOT_FOUND));
        verify(spied).delete(owner, "1,2");

        mvc.perform(delete("/wdata/datasources/{ids}", dorisId + "," + pgId)
                .requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.code").value("0"));
        assertEquals(404, statusCode(() -> service.get(owner, Long.parseLong(pgId))));
        assertEquals(404, statusCode(() -> service.get(owner, Long.parseLong(dorisId))));

        expect(mvc, owner, assignedId, 409, UNASSIGN);
        expect(mvc, owner, Long.toString(ABSENT), 404, NOT_FOUND);
        expect(mvc, owner, theirs, 403, "未分配的数据源仅允许创建者管理");
        expect(mvc, noRemove, assignedId, 403, "没有操作权限");
        for (String ids : List.of("abc", "0", "01", "+1", " 1", "1,,2", "9223372036854775808")) {
            expect(mvc, owner, ids, 400, INVALID);
        }
        assertEquals("0", row(Long.parseLong(assignedId)).get("del_flag"));
        assertEquals("0", row(Long.parseLong(theirs)).get("del_flag"));
    }

    private static void expect(MockMvc mvc, Principal principal, String ids, int code, String message) throws Exception {
        mvc.perform(delete("/wdata/datasources/{ids}", ids).requestAttr(IdentityFilter.PRINCIPAL, principal))
            .andExpect(MockMvcResultMatchers.status().is(code))
            .andExpect(jsonPath("$.success").value(false))
            .andExpect(jsonPath("$.code").value(Integer.toString(code)))
            .andExpect(jsonPath("$.msg").value(message));
    }

    private record Alive(long version, byte[] ciphertext) {}

    /**
     * Copy of the JDBC-level pause in DatasourceSnapshotPostgresTest, armed on the assignment snapshot that
     * batch delete reads before it locks any source row.
     */
    private static final class PausingJdbc extends NamedParameterJdbcTemplate {
        private final CountDownLatch read = new CountDownLatch(1);
        private final CountDownLatch resume = new CountDownLatch(1);
        private final AtomicBoolean armed = new AtomicBoolean();
        private volatile Thread reader;

        PausingJdbc(DriverManagerDataSource datasource) { super(datasource); }

        void pauseAfterAssignmentRead() {
            reader = Thread.currentThread();
            armed.set(true);
        }

        boolean isReaderThread() { return Thread.currentThread() == reader; }

        @Override
        public List<Map<String, Object>> queryForList(String sql, SqlParameterSource paramSource)
            throws DataAccessException {
            List<Map<String, Object>> result = super.queryForList(sql, paramSource);
            if (isReaderThread() && sql.startsWith("SELECT r.datasource_id, r.project_id")
                && armed.compareAndSet(true, false)) {
                read.countDown();
                try {
                    if (!resume.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("reader timed out");
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException("reader interrupted");
                }
            }
            return result;
        }
    }

    private long createProject(Principal principal) {
        return Long.parseLong(inTxResult(() -> projects.create(principal,
            new ProjectInput("批量删除测试", Long.toString(principal.userId()), null, "1", null))));
    }

    private Alive alive(long id) {
        return new Alive(version(id), ciphertext(id));
    }

    private void assertUntouched(long id, Alive before) {
        assertEquals("0", row(id).get("del_flag"), "source " + id + " must not be deleted");
        assertEquals(before.version(), version(id), "version of source " + id + " must not change");
        assertArrayEquals(before.ciphertext(), ciphertext(id), "ciphertext of source " + id + " must remain");
    }

    private long version(long id) {
        Long value = jdbc.queryForObject("SELECT version FROM da_datasource WHERE tenant_id=:tenant AND id=:id",
            args(id), Long.class);
        return value == null ? -1L : value;
    }

    private byte[] ciphertext(long id) {
        return jdbc.queryForObject("SELECT secret_bytes FROM wdata_datasource_secret "
            + "WHERE tenant_id=:tenant AND datasource_id=:id", args(id), byte[].class);
    }

    private int secretCount(long id) {
        Long count = jdbc.queryForObject("SELECT count(*) FROM wdata_datasource_secret "
            + "WHERE tenant_id=:tenant AND datasource_id=:id", args(id), Long.class);
        return count == null ? 0 : count.intValue();
    }

    private Map<String, Object> row(long id) {
        return jdbc.queryForMap("SELECT del_flag, version, update_by, updater_id, update_time, create_time "
            + "FROM da_datasource WHERE tenant_id=:tenant AND id=:id", args(id));
    }

    private void setUpdateTime(long id, Instant instant) {
        jdbc.update("UPDATE da_datasource SET update_time=:ts WHERE tenant_id=:tenant AND id=:id",
            args(id).addValue("ts", Timestamp.from(instant)));
    }

    private MapSqlParameterSource args(long id) {
        return new MapSqlParameterSource("tenant", tenant).addValue("id", id);
    }

    private long count(String query) {
        Long count = jdbc.queryForObject(query, new MapSqlParameterSource("tenant", tenant), Long.class);
        return count == null ? 0L : count;
    }

    private static Input pg(String name, String host, long... projectIds) {
        List<String> ids = Arrays.stream(projectIds).mapToObj(Long::toString).toList();
        return new Input(null, name, "PostgreSQL", host, 5432, "test_db", "public", "reader",
            PASSWORD, "require", "隔离批量删除", null, "0", ids);
    }

    private static Input doris(String name, String host) {
        return new Input(null, name, "Doris", host, 9030, "demo_db", "demo_db", "doris_reader",
            PASSWORD, "disable", "隔离批量删除", null, "0", List.of());
    }

    private static Input assigned(long id, Input original, long... projectIds) {
        List<String> ids = Arrays.stream(projectIds).mapToObj(Long::toString).toList();
        return new Input(Long.toString(id), original.datasourceName(), original.datasourceType(), original.ip(),
            original.port(), original.database(), original.schema(), original.username(), null,
            original.sslMode(), original.description(), original.remark(), original.validFlag(), ids);
    }

    private static Principal principal(long user, long userTenant, Set<String> permissions) {
        return new Principal(user, userTenant, "test-user", false, permissions, "Bearer test", Long.toString(userTenant));
    }

    private <T> T inTxResult(Supplier<T> action) {
        return transactions.execute(status -> action.get());
    }

    private static int statusCode(Runnable action) {
        return assertThrows(ResponseStatusException.class, action::run).getStatusCode().value();
    }

    private static String reason(Runnable action) {
        ResponseStatusException rejected = assertThrows(ResponseStatusException.class, action::run);
        assertEquals(409, rejected.getStatusCode().value());
        return rejected.getReason();
    }
}
