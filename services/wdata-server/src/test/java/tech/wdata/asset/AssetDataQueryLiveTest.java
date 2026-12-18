package tech.wdata.asset;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceModels;
import tech.wdata.datasource.DatasourceSecrets;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DorisDatasourceConnector;
import tech.wdata.datasource.PgDatasourceConnector;
import tech.wdata.datasource.SelectExecution;
import tech.wdata.datasource.SelectOutcome;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectService;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The data preview and the query page against the isolated stack's real PostgreSQL and Doris: the
 * preview rides the read-only query entry on the registered schema, and the query endpoint passes
 * the caller's statement through with its rules and caps. Every credential comes from the runner;
 * the tables are the runner's own fixtures, nothing is created or dropped here.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_SOURCE_PASSWORD", matches = ".+")
class AssetDataQueryLiveTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign", "da:asset:list", "da:asset:query", "da:asset:add", "da:asset:edit",
        "da:dataQuery:list");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private DatasourceService datasources;
    private AssetService assets;
    private Principal owner;
    private long project;
    private long datasource;
    private long assetId;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-asset-query-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        owner = new Principal(11, tenant, "test-user", false, PLATFORM, "Bearer test", Long.toString(tenant));
        ProjectAccess access = new ProjectAccess(jdbc, new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        ProjectService projects = new ProjectService(jdbc, identity, access,
            new tech.wdata.project.ProjectRoleService(jdbc, access, identity),
            new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        String host = env("WDATA_TEST_SOURCE_HOST");
        int port = Integer.parseInt(env("WDATA_TEST_SOURCE_PORT"));
        // The allow-list carries both runner endpoints: the PostgreSQL source and the Doris fixture.
        String allowed = host + ":" + port;
        String dorisHost = System.getenv("WDATA_E2E_DORIS_HOST");
        if (dorisHost != null && !dorisHost.isBlank()) {
            allowed += "," + dorisHost + ":" + env("WDATA_E2E_DORIS_PORT");
        }
        PgDatasourceConnector connector = new PgDatasourceConnector(allowed);
        datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
        assets = new AssetService(jdbc, transactions, datasources);
        project = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new tech.wdata.project.ProjectModels.ProjectInput("查询页测试", "11", null, "1", null))));
        datasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null, "查询页源", "PostgreSQL",
            host, port, env("WDATA_TEST_SOURCE_DATABASE"), "fixture", env("WDATA_TEST_SOURCE_USER"),
            env("WDATA_TEST_SOURCE_PASSWORD"), "disable", "synthetic", null, "1", List.of(Long.toString(project)))));
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (String table : List.of("da_asset_column", "da_asset_project_rel", "da_asset",
            "wdata_datasource_secret", "da_datasource_project_rel", "da_datasource",
            "wdata_project_member_role", "wdata_project_role_permission", "wdata_project_role",
            "att_project_user_rel", "att_project")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    private void registerFixtureAsset() {
        List<AssetModels.Id> created = assets.register(owner, new AssetModels.RegisterInput(
            Long.toString(project), Long.toString(datasource), null, "1", null, null, null, null, null,
            List.of(new AssetModels.RegisterItem("customer_%", null, null))));
        assetId = Long.parseLong(created.get(0).id());
    }

    @Test
    void previewReadsTheRegisteredSchemaThroughTheQueryEntry() {
        registerFixtureAsset();
        AssetService.Preview preview = assets.preview(owner, assetId, project);
        assertEquals(3, preview.columns().size());
        assertEquals(3, preview.rows().size());
        assertTrue(!preview.truncated());
        assertEquals("alpha", preview.rows().get(0).get(2));
    }

    @Test
    void queryEndpointPassesStatementsThroughTheRulesAndCaps() {
        SelectExecution ok = assets.query(owner, project, datasource,
            "SELECT id, note FROM \"customer_%\" ORDER BY id", 2);
        assertEquals(SelectOutcome.COMPLETED, ok.outcome(), ok.reason());
        assertEquals(2, ok.selection().rows().size());
        assertTrue(ok.selection().truncated());
        // Statement rules run in the datasource domain, not here.
        assertEquals(400, status(() -> assets.query(owner, project, datasource, "DELETE FROM t", 10)));
        // A refusal from the database keeps its fixed shape without echoing the statement.
        SelectExecution missing = assets.query(owner, project, datasource, "SELECT * FROM nope_missing", 10);
        assertEquals(SelectOutcome.REFUSED, missing.outcome());
        assertTrue(missing.reason().startsWith("数据库拒绝了查询"), missing.reason());
        // A caller without the query permission is refused.
        assertEquals(403, status(() -> assets.query(
            new Principal(11, tenant, "test-user", false,
                Set.of("da:dataSource:query", "da:dataSource:list"), "Bearer test", Long.toString(tenant)),
            project, datasource, "SELECT 1", 10)));
    }

    /**
     * The Doris leg, on the runner's own query fixture: wi18_doris.doris_select_rows (1200 rows) read
     * by the reader account, so the preview is truncated at 100 rows and the query page reads it too.
     */
    @Test
    @org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named = "WDATA_E2E_DORIS_PASSWORD", matches = ".+")
    void previewAndQueryAlsoWorkAgainstRealDoris() {
        String host = env("WDATA_E2E_DORIS_HOST");
        int port = Integer.parseInt(env("WDATA_E2E_DORIS_PORT"));
        String database = env("WDATA_E2E_DORIS_DATABASE");
        long dorisDatasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null,
            "Doris 查询源", "Doris", host, port, database, database, env("WDATA_E2E_DORIS_USERNAME"),
            env("WDATA_E2E_DORIS_PASSWORD"), "disable", "synthetic", null, "1",
            List.of(Long.toString(project)))));
        List<AssetModels.Id> created = assets.register(owner, new AssetModels.RegisterInput(
            Long.toString(project), Long.toString(dorisDatasource), null, "1", null, null, null, null, null,
            List.of(new AssetModels.RegisterItem("doris_select_rows", null, null))));
        long dorisAsset = Long.parseLong(created.get(0).id());
        // The row count rides the read-only query entry on the registered account.
        assertEquals(1200L, assets.get(owner, dorisAsset).dataCount());
        AssetService.Preview preview = assets.preview(owner, dorisAsset, project);
        assertEquals(2, preview.columns().size());
        assertEquals(100, preview.rows().size());
        assertTrue(preview.truncated());
        SelectExecution query = assets.query(owner, project, dorisDatasource,
            "SELECT row_id FROM `doris_select_rows` ORDER BY row_id", 1);
        assertEquals(SelectOutcome.COMPLETED, query.outcome(), query.reason());
        assertEquals(1, query.selection().rows().size());
        assertEquals("0", query.selection().rows().get(0).get(0));
        assertTrue(query.selection().truncated());
    }

    private static String env(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated environment: " + name);
        return value;
    }

    private static int status(Action action) {
        try {
            action.run();
            return 200;
        } catch (ResponseStatusException ex) {
            return ex.getStatusCode().value();
        }
    }

    private interface Action {
        void run();
    }
}
