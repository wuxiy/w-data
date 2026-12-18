package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Base64;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.project.ProjectAccess;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The read-only query entry against the isolated stack's real PostgreSQL: rows, caps, result
 * classification and the authorization parity with discovery. Every account comes from the runner
 * through the environment; the fixture rows are the runner's synthetic ones.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_SOURCE_PASSWORD", matches = ".+")
class PgDatasourceSelectLiveTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private ConnectionInfo source;
    private String sourcePassword;
    private PgDatasourceConnector connector;
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private DatasourceService datasources;
    private long project;
    private long datasource;

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated environment: " + name);
        return value;
    }

    private PgDatasourceConnector connector() {
        if (connector == null) {
            source();
            connector = new PgDatasourceConnector(source.host() + ":" + source.port());
        }
        return connector;
    }

    private void prepareServiceFixture() {
        PgDatasourceConnector connector = connector();
        password();
        String url = required("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-select-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, required("WDATA_TEST_DB_USER"),
            required("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        ProjectAccess access = new ProjectAccess(jdbc, new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        tech.wdata.project.ProjectService projects = new tech.wdata.project.ProjectService(jdbc, identity, access,
            new tech.wdata.project.ProjectRoleService(jdbc, access, identity),
            new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
        project = Long.parseLong(transactions.execute(status -> projects.create(principal(11),
            new tech.wdata.project.ProjectModels.ProjectInput("查询测试", "11", null, "1", null))));
        datasource = Long.parseLong(datasources.create(principal(11), new Input(null, "查询源-11", "PostgreSQL",
            source.host(), source.port(), source.database(), "fixture", source.username(), sourcePassword,
            "disable", "synthetic", null, "1", List.of(Long.toString(project)))));
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (String table : List.of("wdata_datasource_secret", "da_datasource_project_rel", "da_datasource",
            "att_project_user_rel", "att_project", "wdata_project_member_role", "wdata_project_role_permission",
            "wdata_project_role")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    @Test
    void returnsRowsWithTheirColumnsAndAppliesTheRowCap() {
        ConnectionInfo info = source();
        PgDatasourceConnector connector = connector();
        SelectExecution plain = connector.executeSelect(info, password(), "fixture",
            "SELECT id, note FROM \"customer_%\" ORDER BY id", 1000);
        assertEquals(SelectOutcome.COMPLETED, plain.outcome(), plain.reason());
        Selection selection = plain.selection();
        assertEquals(List.of("id", "note"), selection.columns().stream().map(Selection.SelectionColumn::name).toList());
        assertEquals(3, selection.rows().size());
        assertEquals(List.of("1", "alpha"), selection.rows().get(0));
        assertFalse(selection.truncated());
        SelectExecution capped = connector.executeSelect(info, password(), "fixture",
            "SELECT n FROM generate_series(1, 30) AS g(n)", 10);
        assertEquals(SelectOutcome.COMPLETED, capped.outcome(), capped.reason());
        assertEquals(10, capped.selection().rows().size());
        assertTrue(capped.selection().truncated());
        SelectExecution withinCap = connector.executeSelect(info, password(), "fixture",
            "SELECT n FROM generate_series(1, 30) AS g(n)", 1000);
        assertEquals(30, withinCap.selection().rows().size());
        assertFalse(withinCap.selection().truncated());
    }

    @Test
    void wrapsWithQueriesAndKeepsTheSessionOnTheRegisteredSchema() {
        PgDatasourceConnector connector = connector();
        SelectExecution with = connector.executeSelect(source(), password(), "fixture",
            "WITH c AS (SELECT 1 AS one, 'a' AS tag) SELECT one, tag FROM c", 10);
        assertEquals(SelectOutcome.COMPLETED, with.outcome(), with.reason());
        assertEquals(List.of("1", "a"), with.selection().rows().get(0));
        // The unqualified table name resolves through the registered schema's search path.
        SelectExecution unqualified = connector.executeSelect(source(), password(), "fixture",
            "SELECT count(*) AS n FROM \"customer_%\"", 10);
        assertEquals("3", unqualified.selection().rows().get(0).get(0));
    }

    @Test
    void oversizedCellsAndTotalsAreNulledOrCutAndFlagged() {
        PgDatasourceConnector connector = connector();
        SelectExecution cell = connector.executeSelect(source(), password(), "fixture",
            "SELECT repeat('a', 1100000) AS big", 10);
        assertEquals(SelectOutcome.COMPLETED, cell.outcome(), cell.reason());
        assertNull(cell.selection().rows().get(0).get(0));
        assertTrue(cell.selection().truncated());
        SelectExecution total = connector.executeSelect(source(), password(), "fixture",
            "SELECT repeat('a', 900000) AS big FROM generate_series(1, 10)", 1000);
        assertEquals(SelectOutcome.COMPLETED, total.outcome(), total.reason());
        assertTrue(total.selection().rows().size() < 10, String.valueOf(total.selection().rows().size()));
        assertTrue(total.selection().truncated());
        // The cells of the stopped read stay under the per-cell cap, so none of them was nulled.
        assertTrue(total.selection().rows().stream().allMatch(row -> row.get(0) != null));
    }

    @Test
    void anOverlongQueryEndsUnknownWithoutEchoingAnything() {
        SelectExecution slow = connector().executeSelect(source(), password(), "fixture",
            "SELECT pg_sleep(40) AS slept", 10);
        assertEquals(SelectOutcome.UNKNOWN, slow.outcome(), slow.reason());
        assertEquals("查询超时，结果未知", slow.reason());
        assertNull(slow.selection());
        assertFalse(slow.reason().contains("pg_sleep"));
    }

    @Test
    void databaseErrorsAreRefusalsWithoutStatementEchoOrCredentials() {
        PgDatasourceConnector connector = connector();
        SelectExecution missing = connector.executeSelect(source(), password(), "fixture",
            "SELECT definitely_missing_column FROM \"customer_%\"", 10);
        assertEquals(SelectOutcome.REFUSED, missing.outcome());
        assertTrue(missing.reason().startsWith("数据库拒绝了查询"), missing.reason());
        assertFalse(missing.reason().contains("definitely_missing"));
        assertFalse(missing.reason().contains(password()));
        SelectExecution broken = connector.executeSelect(source(), password(), "fixture",
            "SELECT FROM WHERE", 10);
        assertEquals(SelectOutcome.REFUSED, broken.outcome());
        assertTrue(broken.reason().startsWith("数据库拒绝了查询"), broken.reason());
    }

    @Test
    void theServiceEnforcesDiscoveryAuthorizationAndTheStatementRules() {
        prepareServiceFixture();
        Principal owner = principal(11);
        SelectExecution ok = datasources.select(owner, project, datasource,
            "SELECT id FROM \"customer_%\" ORDER BY id", 10);
        assertEquals(SelectOutcome.COMPLETED, ok.outcome(), ok.reason());
        assertEquals(3, ok.selection().rows().size());
        // The statement rules run inside the domain, before any connection is opened.
        for (String statement : List.of("SELECT 1; DROP TABLE t", "DELETE FROM t", "SELECT 1 INTO out_table",
            "WITH w AS (INSERT INTO t VALUES (1)) SELECT * FROM w", "SET search_path TO public", "")) {
            assertEquals(400, status(() -> datasources.select(owner, project, datasource, statement, 10)), statement);
        }
        assertEquals(400, status(() -> datasources.select(owner, project, datasource, "SELECT 1", 0)));
        assertEquals(400, status(() -> datasources.select(owner, project, datasource, "SELECT 1", 1001)));
        // Same authorization verdicts as the discovery endpoints: a member without the project
        // permission is 403, a non-member 404, everything else out of reach 404.
        assertEquals(403, status(() -> datasources.select(principal(22), project, datasource, "SELECT 1", 10)));
        assertEquals(404, status(() -> datasources.select(principal(33, false), project, datasource, "SELECT 1", 10)));
        assertEquals(404, status(() -> datasources.select(owner, project + 1, datasource, "SELECT 1", 10)));
        assertEquals(400, status(() -> datasources.requireFilterFragment("a UNION SELECT 1")));
        datasources.requireFilterFragment("amount > 10");
    }

    private ConnectionInfo source() {
        if (source == null) {
            source = new ConnectionInfo(required("WDATA_TEST_SOURCE_HOST"),
                Integer.parseInt(required("WDATA_TEST_SOURCE_PORT")), required("WDATA_TEST_SOURCE_DATABASE"),
                required("WDATA_TEST_SOURCE_USER"), "disable");
        }
        return source;
    }

    private String password() {
        if (sourcePassword == null) sourcePassword = required("WDATA_TEST_SOURCE_PASSWORD");
        return sourcePassword;
    }

    private Principal principal(long user) {
        return principal(user, true);
    }

    private Principal principal(long user, boolean member) {
        Principal principal = new Principal(user, tenant, "test-user", false, PLATFORM, "Bearer test",
            Long.toString(tenant));
        if (member && user != 11) {
            jdbc.update("INSERT INTO att_project_user_rel (tenant_id,project_id,user_id,valid_flag,del_flag) "
                + "VALUES (:tenant,:project,:user,'1','0') ON CONFLICT DO NOTHING",
                new MapSqlParameterSource("tenant", tenant).addValue("project", project).addValue("user", user));
        }
        return principal;
    }

    private interface Action {
        void run();
    }

    private static int status(Action action) {
        try {
            action.run();
            return 200;
        } catch (org.springframework.web.server.ResponseStatusException ex) {
            return ex.getStatusCode().value();
        }
    }
}
