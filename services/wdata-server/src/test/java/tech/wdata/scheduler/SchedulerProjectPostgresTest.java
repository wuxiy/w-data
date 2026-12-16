package tech.wdata.scheduler;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.project.JdbcProjectLinkTargets;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectRoleService;
import tech.wdata.project.ProjectService;
import tech.wdata.scheduler.SchedulerProjectGateway.RemoteProject;
import tech.wdata.scheduler.SchedulerProjectSynchronizer.Attempt;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class SchedulerProjectPostgresTest {
    private final long tenant = Math.abs(System.nanoTime());
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate tx;
    private FakeGateway gateway;
    private SchedulerProjectSynchronizer sync;
    private ProjectService projects;
    private Principal admin;

    @BeforeEach
    void setup() {
        DriverManagerDataSource ds = new DriverManagerDataSource(System.getenv("WDATA_TEST_DB_URL"),
            System.getenv("WDATA_TEST_DB_USER"), System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        gateway = new FakeGateway();
        JdbcSchedulerProjectLinks links = new JdbcSchedulerProjectLinks(jdbc);
        ProjectAccess access = new ProjectAccess(jdbc, links);
        sync = new SchedulerProjectSynchronizer(links, new JdbcProjectLinkTargets(jdbc), tx, gateway);
        IdentityClient identity = mock(IdentityClient.class);
        projects = new ProjectService(jdbc, identity, access, new ProjectRoleService(jdbc, access, identity), links);
        admin = new Principal(11, tenant, "test", true, Set.of(), "Bearer test", Long.toString(tenant));
    }

    @AfterEach
    void cleanup() {
        jdbc.update("DELETE FROM att_project_user_rel WHERE tenant_id=:tenant", args());
        jdbc.update("DELETE FROM att_project WHERE tenant_id=:tenant", args());
    }

    @Test
    void successfulCreateIsConfirmedAndStoredTogetherWithProjectCode() {
        long project = project();
        Attempt attempt = sync.claimPending();
        assertEquals("UNKNOWN", state(project));
        sync.create(attempt);
        assertEquals("LINKED", state(project));
        assertEquals("123456789012345", code(project));
        assertEquals(1, gateway.creates);
    }

    @Test
    void unavailableSchedulerLeavesUnattemptedProjectPending() {
        long project = project();
        gateway.unavailable = true;
        sync.runOnce();
        assertEquals("PENDING", state(project));
        assertEquals(0, gateway.creates);
    }

    @Test
    void lostResponseAndRestartReconcileWithoutRepeatingCreate() {
        long project = project();
        Attempt attempt = sync.claimPending();
        gateway.loseResponse = true;
        sync.create(attempt);
        assertEquals("UNKNOWN", state(project));
        assertEquals(1, gateway.creates);

        SchedulerProjectSynchronizer restarted = new SchedulerProjectSynchronizer(
            new JdbcSchedulerProjectLinks(jdbc), new JdbcProjectLinkTargets(jdbc), tx, gateway);
        restarted.reconcile(attempt);
        assertEquals("LINKED", state(project));
        assertEquals("123456789012345", code(project));
        assertEquals(1, gateway.creates);
    }

    @Test
    void absentResultDoesNotRetryCreationEvenIfTheRemoteAppearsLater() {
        long project = project();
        Attempt attempt = sync.claimPending(); // Simulates a crash before the request is sent.
        sync.reconcile(attempt);
        assertEquals("UNKNOWN", state(project));
        assertNull(code(project));
        gateway.projects.add(new RemoteProject("456", attempt.name(), attempt.marker()));
        sync.reconcile(attempt);
        assertEquals("LINKED", state(project));
        assertEquals(0, gateway.creates);
    }

    @Test
    void foreignMarkerAndDuplicateRemoteCodesNeverBecomeLinked() {
        long first = project();
        Attempt collision = sync.claimPending();
        gateway.projects.add(new RemoteProject("456", collision.name(), "foreign marker"));
        sync.reconcile(collision);
        assertEquals("FAILED", state(first));
        assertEquals(409, assertThrows(ResponseStatusException.class,
            () -> tx.executeWithoutResult(s -> projects.delete(admin, first))).getStatusCode().value());

        long second = project();
        Attempt a = sync.claimPending();
        gateway.projects.clear();
        gateway.projects.add(new RemoteProject("456", a.name(), a.marker()));
        sync.reconcile(a);
        assertEquals("LINKED", state(second));
        long third = project();
        Attempt b = sync.claimPending();
        gateway.projects.clear();
        gateway.projects.add(new RemoteProject("456", b.name(), b.marker()));
        sync.reconcile(b);
        assertEquals("FAILED", state(third));
        assertNull(code(third));
    }

    @Test
    void concurrentClaimsIssueAtMostOneAttempt() throws Exception {
        long project = project();
        CountDownLatch start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var one = pool.submit(() -> { start.await(); return sync.claimPending(); });
            var two = pool.submit(() -> { start.await(); return sync.claimPending(); });
            start.countDown();
            List<Attempt> attempts = new ArrayList<>();
            Attempt first = one.get(15, TimeUnit.SECONDS);
            Attempt second = two.get(15, TimeUnit.SECONDS);
            if (first != null) attempts.add(first);
            if (second != null) attempts.add(second);
            assertEquals(1, attempts.size());
            assertEquals("UNKNOWN", state(project));
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void deleteHoldingProjectLockPreventsClaimAndUnknownCannotBeDeleted() throws Exception {
        long project = project();
        CountDownLatch deleted = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        var pool = Executors.newSingleThreadExecutor();
        try {
            var deletion = pool.submit(() -> tx.executeWithoutResult(s -> {
                projects.delete(admin, project);
                deleted.countDown();
                try {
                    if (!release.await(10, TimeUnit.SECONDS)) throw new AssertionError("release timeout");
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    throw new AssertionError(ex);
                }
            }));
            assertTrue(deleted.await(10, TimeUnit.SECONDS));
            assertNull(sync.claimPending());
            release.countDown();
            deletion.get(10, TimeUnit.SECONDS);
            assertNull(sync.claimPending());
            long second = project();
            assertNotNull(sync.claimPending());
            assertEquals(409, assertThrows(ResponseStatusException.class,
                () -> tx.executeWithoutResult(s -> projects.delete(admin, second))).getStatusCode().value());
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }

    @Test
    void staleAttemptCannotOverwriteNewerAttempt() {
        long project = project();
        Attempt old = sync.claimPending();
        jdbc.update("UPDATE wdata_scheduler_project SET attempt_id=:next WHERE tenant_id=:tenant "
            + "AND project_id=:project", args().addValue("project", project).addValue("next", UUID.randomUUID()));
        gateway.projects.add(new RemoteProject("456", old.name(), old.marker()));
        sync.reconcile(old);
        assertEquals("UNKNOWN", state(project));
        assertNull(code(project));
    }

    @Test
    void claimSkipsTheOlderCandidateWhoseProjectRowAnotherTransactionHolds() throws Exception {
        long older = project();
        long newer = project();
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        var pool = Executors.newSingleThreadExecutor();
        try {
            var holder = pool.submit(() -> tx.executeWithoutResult(s -> {
                jdbc.queryForList("SELECT id FROM att_project WHERE tenant_id=:tenant AND id=:project FOR UPDATE",
                    args().addValue("project", older), Long.class);
                locked.countDown();
                try {
                    if (!release.await(10, TimeUnit.SECONDS)) throw new AssertionError("release timeout");
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    throw new AssertionError(ex);
                }
            }));
            assertTrue(locked.await(10, TimeUnit.SECONDS));
            Attempt attempt = sync.claimPending();
            assertNotNull(attempt);
            assertEquals(newer, attempt.projectId());
            assertEquals("PENDING", state(older));
            assertEquals("UNKNOWN", state(newer));
            release.countDown();
            holder.get(10, TimeUnit.SECONDS);
            assertEquals(older, sync.claimPending().projectId());
            assertEquals("UNKNOWN", state(older));
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }

    @Test
    void remoteCodeConflictFailsWithoutWritingTheCodeAndALocalCodeConflictKeepsTheLocalCode() {
        long first = project();
        Attempt owner = sync.claimPending();
        gateway.projects.add(new RemoteProject("456", owner.name(), owner.marker()));
        sync.reconcile(owner);
        assertEquals("LINKED", state(first));

        long duplicate = project();
        Attempt collision = sync.claimPending();
        gateway.projects.clear();
        gateway.projects.add(new RemoteProject("456", collision.name(), collision.marker()));
        sync.reconcile(collision);
        assertEquals("FAILED", state(duplicate));
        assertEquals("REMOTE_CODE_CONFLICT", reason(duplicate));
        assertNull(code(duplicate));

        long legacy = project();
        jdbc.update("UPDATE att_project SET code='999' WHERE tenant_id=:tenant AND id=:project",
            args().addValue("project", legacy));
        Attempt mismatch = sync.claimPending();
        gateway.projects.clear();
        gateway.projects.add(new RemoteProject("457", mismatch.name(), mismatch.marker()));
        sync.reconcile(mismatch);
        assertEquals("FAILED", state(legacy));
        assertEquals("LOCAL_CODE_CONFLICT", reason(legacy));
        assertEquals("999", code(legacy));
    }

    private long project() {
        Long id = jdbc.queryForObject("INSERT INTO att_project(tenant_id,name,manager_id) "
            + "VALUES(:tenant,'调度测试',11) RETURNING id", args(), Long.class);
        assertNotNull(id);
        jdbc.update("INSERT INTO wdata_scheduler_project(tenant_id,project_id) VALUES(:tenant,:project)",
            args().addValue("project", id));
        return id;
    }

    private String state(long project) {
        return jdbc.queryForObject("SELECT status FROM wdata_scheduler_project WHERE tenant_id=:tenant "
            + "AND project_id=:project", args().addValue("project", project), String.class);
    }

    private String reason(long project) {
        return jdbc.queryForObject("SELECT reason FROM wdata_scheduler_project WHERE tenant_id=:tenant "
            + "AND project_id=:project", args().addValue("project", project), String.class);
    }

    private String code(long project) {
        return jdbc.queryForObject("SELECT code FROM att_project WHERE tenant_id=:tenant AND id=:project",
            args().addValue("project", project), String.class);
    }

    private MapSqlParameterSource args() { return new MapSqlParameterSource("tenant", tenant); }

    private static class FakeGateway implements SchedulerProjectGateway {
        final List<RemoteProject> projects = new ArrayList<>();
        int creates;
        boolean loseResponse;
        boolean unavailable;
        public String targetId() { return "test-ds"; }
        public void checkAvailable() {
            if (unavailable) throw new IllegalStateException("synthetic outage");
        }
        public RemoteProject create(String name, String marker) {
            creates++;
            RemoteProject created = new RemoteProject("123456789012345", name, marker);
            projects.add(created);
            if (loseResponse) throw new IllegalStateException("simulated dropped response");
            return created;
        }
        public RemoteProject get(String code) {
            return projects.stream().filter(p -> p.code().equals(code)).findFirst().orElseThrow();
        }
        public List<RemoteProject> find(String name) {
            return projects.stream().filter(p -> p.name().equals(name)).toList();
        }
    }
}
