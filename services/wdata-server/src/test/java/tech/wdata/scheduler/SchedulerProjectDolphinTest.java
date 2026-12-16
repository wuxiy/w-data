package tech.wdata.scheduler;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.project.JdbcProjectLinkTargets;
import tech.wdata.scheduler.SchedulerProjectGateway.RemoteProject;
import tech.wdata.scheduler.SchedulerProjectSynchronizer.Attempt;

/** Opt-in: requires a disposable, separately initialized DS and w-data database. */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DS_BASE_URL", matches = ".+")
class SchedulerProjectDolphinTest {
    private final long tenant = Math.abs(System.nanoTime());
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private DolphinSchedulerProjectGateway gateway;

    @BeforeEach
    void setup() {
        DriverManagerDataSource ds = new DriverManagerDataSource(System.getenv("WDATA_TEST_DB_URL"),
            System.getenv("WDATA_TEST_DB_USER"), System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        gateway = new DolphinSchedulerProjectGateway(System.getenv("WDATA_TEST_DS_BASE_URL"),
            System.getenv("WDATA_TEST_DS_TOKEN"), "disposable-ds");
    }

    @AfterEach
    void cleanup() {
        jdbc.update("DELETE FROM att_project WHERE tenant_id=:tenant", args());
    }

    @Test
    void workerCreatesAndConfirmsARealProject() {
        long project = project();
        var sync = new SchedulerProjectSynchronizer(new JdbcSchedulerProjectLinks(jdbc),
            new JdbcProjectLinkTargets(jdbc), transactions, gateway);
        sync.runOnce();
        assertEquals("LINKED", status(project));
        String code = jdbc.queryForObject("SELECT code FROM att_project WHERE tenant_id=:tenant AND id=:project",
            args().addValue("project", project), String.class);
        assertNotNull(code);
        RemoteProject remote = gateway.get(code);
        assertTrue(remote.name().startsWith("wd-"));
        assertTrue(remote.description().startsWith("wdata-project:"));
        assertEquals(1, gateway.find(remote.name()).size());
    }

    @Test
    void droppedCreateResponseIsReconciledAgainstRealDsWithoutAnotherCreate() {
        long project = project();
        class DropResponse implements SchedulerProjectGateway {
            int creates;
            public String targetId() { return gateway.targetId(); }
            public void checkAvailable() { gateway.checkAvailable(); }
            public RemoteProject create(String name, String marker) {
                creates++;
                gateway.create(name, marker);
                throw new IllegalStateException("synthetic lost response after remote success");
            }
            public RemoteProject get(String code) { return gateway.get(code); }
            public List<RemoteProject> find(String name) { return gateway.find(name); }
        }
        DropResponse drop = new DropResponse();
        var beforeRestart = new SchedulerProjectSynchronizer(new JdbcSchedulerProjectLinks(jdbc),
            new JdbcProjectLinkTargets(jdbc), transactions, drop);
        Attempt attempt = beforeRestart.claimPending();
        assertNotNull(attempt);
        beforeRestart.create(attempt);
        assertEquals("UNKNOWN", status(project));
        var afterRestart = new SchedulerProjectSynchronizer(new JdbcSchedulerProjectLinks(jdbc),
            new JdbcProjectLinkTargets(jdbc), transactions, drop);
        afterRestart.reconcile(attempt);
        assertEquals("LINKED", status(project));
        assertEquals(1, drop.creates);
        assertEquals(1, gateway.find(attempt.name()).size());
    }

    private long project() {
        Long id = jdbc.queryForObject("INSERT INTO att_project(tenant_id,name,manager_id) "
            + "VALUES(:tenant,'真实调度联调',11) RETURNING id", args(), Long.class);
        assertNotNull(id);
        jdbc.update("INSERT INTO wdata_scheduler_project(tenant_id,project_id) VALUES(:tenant,:project)",
            args().addValue("project", id));
        return id;
    }

    private String status(long id) {
        return jdbc.queryForObject("SELECT status FROM wdata_scheduler_project WHERE tenant_id=:tenant "
            + "AND project_id=:project", args().addValue("project", id), String.class);
    }

    private MapSqlParameterSource args() { return new MapSqlParameterSource("tenant", tenant); }
}
