package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectRoleService;
import tech.wdata.project.ProjectService;
import tech.wdata.scheduler.JdbcSchedulerProjectLinks;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/** Tests the actual commit between source and credential reads, not just a version change. */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class DatasourceSnapshotPostgresTest {
    private static final String OLD_PASSWORD = "synthetic-old-password";
    private static final String NEW_PASSWORD = "synthetic-new-password";
    private static final Set<String> PLATFORM = Set.of("att:project:add", "da:dataSource:query",
        "da:dataSource:assign", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test");
    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private PausingJdbc jdbc;
    private TransactionTemplate transactions;
    private ProjectAccess access;
    private ProjectService projects;
    private DatasourceSecrets secrets;
    private PgDatasourceConnector connector;
    private DatasourceService service;
    private Principal owner;

    @BeforeEach
    void setup() {
        DriverManagerDataSource db = new DriverManagerDataSource(System.getenv("WDATA_TEST_DB_URL"),
            System.getenv("WDATA_TEST_DB_USER"), System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new PausingJdbc(db);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(db));
        SchedulerProjectLinks links = new JdbcSchedulerProjectLinks(jdbc);
        access = new ProjectAccess(jdbc, links);
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        ProjectRoleService roles = new ProjectRoleService(jdbc, access, identity);
        projects = new ProjectService(jdbc, identity, access, roles, links);
        secrets = new DatasourceSecrets(Base64.getEncoder().encodeToString(
            "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8)));
        connector = mock(PgDatasourceConnector.class);
        service = new DatasourceService(jdbc, transactions, access, secrets, connector);
        owner = principal(11);
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenant);
        jdbc.update("DELETE FROM da_datasource WHERE tenant_id=:tenant", args);
        jdbc.update("DELETE FROM att_project_user_rel WHERE tenant_id=:tenant", args);
        jdbc.update("DELETE FROM att_project WHERE tenant_id=:tenant", args);
    }

    @Test
    void metadataUsesThePasswordFromTheSameSnapshotAsTheOldTarget() throws Exception {
        runRotationRace(Operation.METADATA);
    }

    @Test
    void savedConnectionTestUsesThePasswordFromTheSameSnapshotAsTheOldTarget() throws Exception {
        runRotationRace(Operation.TEST);
    }

    @Test
    void updateTestUsesThePasswordFromTheSameSnapshotAsTheOldTarget() throws Exception {
        runRotationRace(Operation.UPDATE);
    }

    @Test
    void enableStatusUsesThePasswordFromTheSameSnapshotAsTheOldTarget() throws Exception {
        runRotationRace(Operation.ENABLE);
    }

    @Test
    void disableStatusRejectsStaleVersionWithoutNetworkCall() throws Exception {
        runRotationRace(Operation.DISABLE);
    }

    @Test
    void nonMemberIsRejectedBeforeCredentialDecryption() {
        long project = createProject();
        long id = Long.parseLong(service.create(owner, input(null, "old.example", OLD_PASSWORD, project, "1")));
        long disabledId = Long.parseLong(service.create(owner,
            new Input(null, "凭据并发禁用源", "PostgreSQL", "disabled.example", 5432, "test_db", "public",
                "reader", OLD_PASSWORD, "require", "隔离测试", null, "0", List.of(Long.toString(project)))));
        DatasourceSecrets observedSecrets = spy(secrets);
        DatasourceService observed = new DatasourceService(jdbc, transactions, access, observedSecrets, connector);
        Principal outsider = principal(22);
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> observed.test(outsider, input(Long.toString(id), "old.example", null, project, "1")))
            .getStatusCode().value());
        int snapshotsBefore = jdbc.snapshotReads.get();
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> observed.update(outsider, id, input(Long.toString(id), "old.example", null, project, "1")))
            .getStatusCode().value());
        assertEquals(snapshotsBefore + 1, jdbc.snapshotReads.get(), "the protected path must actually read a snapshot");
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> observed.changeStatus(outsider, id, "0")).getStatusCode().value());
        assertEquals(snapshotsBefore + 2, jdbc.snapshotReads.get(), "status disable must read a snapshot before rejection");
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> observed.changeStatus(outsider, disabledId, "1")).getStatusCode().value());
        assertEquals(snapshotsBefore + 3, jdbc.snapshotReads.get(), "status enable must read a snapshot before rejection");
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> observed.schemas(outsider, project, id)).getStatusCode().value());
        verify(observedSecrets, never()).decrypt(anyLong(), anyLong(), any());
    }

    private enum Operation { METADATA, TEST, UPDATE, ENABLE, DISABLE }

    private void runRotationRace(Operation operation) throws Exception {
        long project = createProject();
        String initialFlag = operation == Operation.ENABLE ? "0" : "1";
        String id = service.create(owner, input(null, "old.example", OLD_PASSWORD, project, initialFlag));
        long source = Long.parseLong(id);
        AtomicReference<ConnectionInfo> seenConnection = new AtomicReference<>();
        AtomicReference<String> seenPassword = new AtomicReference<>();
        AtomicInteger readerNetworkCalls = new AtomicInteger();
        when(connector.schemas(any(), anyString())).thenAnswer(call -> {
            if (jdbc.isReaderThread()) {
                readerNetworkCalls.incrementAndGet();
                seenConnection.set(call.getArgument(0));
                seenPassword.set(call.getArgument(1));
            }
            return List.of("public");
        });
        doAnswer(call -> {
            if (jdbc.isReaderThread()) {
                readerNetworkCalls.incrementAndGet();
                seenConnection.set(call.getArgument(0));
                seenPassword.set(call.getArgument(1));
            }
            return null;
        }).when(connector).test(any(), anyString());

        ExecutorService executor = Executors.newSingleThreadExecutor();
        try {
            Future<ResponseStatusException> future = executor.submit(() -> {
                jdbc.pauseAfterSourceRead();
                return assertThrows(ResponseStatusException.class, () -> {
                    Input original = input(id, "old.example", null, project, initialFlag);
                    switch (operation) {
                        case METADATA -> service.schemas(owner, project, source);
                        case TEST -> service.test(owner, original);
                        case UPDATE -> service.update(owner, source, original);
                        case ENABLE -> service.changeStatus(owner, source, "1");
                        case DISABLE -> service.changeStatus(owner, source, "0");
                    }
                });
            });
            assertTrue(jdbc.read.await(10, TimeUnit.SECONDS), "reader did not obtain the source snapshot");
            service.update(owner, source, input(id, "new.example", NEW_PASSWORD, project, initialFlag));
            jdbc.resume.countDown();
            assertEquals(409, future.get(10, TimeUnit.SECONDS).getStatusCode().value());
            if (operation == Operation.DISABLE) {
                assertEquals(0, readerNetworkCalls.get(), "disabling must not run a network operation");
                assertNull(seenConnection.get(), "disabling must not contact any connection");
                assertNull(seenPassword.get(), "disabling must not pass credentials to connector");
            } else {
                assertNotNull(seenConnection.get(), "the old-target network operation should have run");
                assertEquals("old.example", seenConnection.get().host());
                assertEquals(OLD_PASSWORD, seenPassword.get(), "new credentials must never reach the old target");
            }
            assertEquals(initialFlag, service.get(owner, source).validFlag());
        } finally {
            jdbc.resume.countDown();
            executor.shutdownNow();
        }
    }

    private long createProject() {
        String id = transactions.execute(status -> projects.create(owner,
            new ProjectInput("凭据并发测试", "11", null, "1", null)));
        return Long.parseLong(id);
    }

    private static Input input(String id, String host, String password, long project, String validFlag) {
        return new Input(id, "凭据并发源", "PostgreSQL", host, 5432, "test_db", "public", "reader",
            password, "require", "隔离测试", null, validFlag, List.of(Long.toString(project)));
    }

    private Principal principal(long userId) {
        return new Principal(userId, tenant, "test-user", false, PLATFORM, "Bearer test", Long.toString(tenant));
    }

    private static final class PausingJdbc extends NamedParameterJdbcTemplate {
        private final CountDownLatch read = new CountDownLatch(1);
        private final CountDownLatch resume = new CountDownLatch(1);
        private final AtomicBoolean armed = new AtomicBoolean();
        private final AtomicInteger snapshotReads = new AtomicInteger();
        private volatile Thread reader;

        PausingJdbc(DriverManagerDataSource datasource) { super(datasource); }

        void pauseAfterSourceRead() {
            reader = Thread.currentThread();
            armed.set(true);
        }

        boolean isReaderThread() { return Thread.currentThread() == reader; }

        @Override
        public <T> T queryForObject(String sql, SqlParameterSource args, RowMapper<T> mapper)
            throws DataAccessException {
            T result = super.queryForObject(sql, args, mapper);
            if (sql.contains("LEFT JOIN wdata_datasource_secret s")) snapshotReads.incrementAndGet();
            if (isReaderThread() && sql.startsWith("SELECT d.*") && sql.contains("WHERE d.tenant_id=:tenant")
                && !sql.contains("FOR UPDATE") && armed.compareAndSet(true, false)) {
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
}
