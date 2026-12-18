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
import tech.wdata.asset.AssetModels.Id;
import tech.wdata.asset.AssetModels.Lineage;
import tech.wdata.asset.AssetModels.Lineage;
import tech.wdata.asset.AssetModels.LineageHop;
import tech.wdata.asset.AssetModels.RegisterInput;
import tech.wdata.asset.AssetModels.RegisterItem;
import tech.wdata.datasource.DatasourceModels;
import tech.wdata.datasource.DatasourceSecrets;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DorisDatasourceConnector;
import tech.wdata.datasource.PgDatasourceConnector;
import tech.wdata.linkage.LineageEnd;
import tech.wdata.linkage.LineageLinks;
import tech.wdata.linkage.LineageRegistration;
import tech.wdata.linkage.LineageTask;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectService;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/**
 * Lineage storage and query on the isolated PostgreSQL with the migrations, through the real
 * datasource domain against the runner's real PostgreSQL source: synthetic edges registered by the
 * contract, one hop each way, the identity the datasource domain builds, and the refusals. Edges
 * and rows are the test's own (random tenant) and are removed afterwards.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_SOURCE_PASSWORD", matches = ".+")
class AssetLineagePostgresTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign");
    private static final Set<String> ASSET = Set.of("da:asset:list", "da:asset:query", "da:asset:add",
        "da:asset:edit", "da:assetColumn:list", "da:assetColumn:query", "da:assetColumn:edit");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private ProjectService projects;
    private DatasourceService datasources;
    private AssetService assets;
    /** Registration goes through the contract, as a task domain would. */
    private LineageLinks lineage;
    private LineageService lineageService;
    private Principal owner;
    private long project;
    private long pgDatasource;
    private String host;
    private int port;
    private String database;

    private static String env(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated environment: " + name);
        return value;
    }

    @BeforeEach
    void setup() {
        String url = env("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-lineage-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, env("WDATA_TEST_DB_USER"),
            env("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        owner = new Principal(11, tenant, "test-user", false, union(), "Bearer test", Long.toString(tenant));
        ProjectAccess access = new ProjectAccess(jdbc, new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        projects = new ProjectService(jdbc, identity, access,
            new tech.wdata.project.ProjectRoleService(jdbc, access, identity),
            new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        host = env("WDATA_TEST_SOURCE_HOST");
        port = Integer.parseInt(env("WDATA_TEST_SOURCE_PORT"));
        database = env("WDATA_TEST_SOURCE_DATABASE");
        // The allow-list carries both runner endpoints when the Doris fixture is present.
        String allowed = host + ":" + port;
        if (System.getenv("WDATA_E2E_DORIS_HOST") != null) {
            allowed += "," + env("WDATA_E2E_DORIS_HOST") + ":" + env("WDATA_E2E_DORIS_PORT");
        }
        PgDatasourceConnector connector = new PgDatasourceConnector(allowed);
        datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
        assets = new AssetService(jdbc, transactions, datasources);
        lineageService = new LineageService(jdbc, transactions, datasources, assets);
        lineage = lineageService;
        project = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new tech.wdata.project.ProjectModels.ProjectInput("血缘测试", "11", null, "1", null))));
        pgDatasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null, "血缘源", "PostgreSQL",
            host, port, database, "fixture", env("WDATA_TEST_SOURCE_USER"), env("WDATA_TEST_SOURCE_PASSWORD"),
            "disable", "synthetic", null, "1", List.of(Long.toString(project)))));
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (String table : List.of("lineage_edge", "da_asset_column", "da_asset_project_rel", "da_asset",
            "wdata_datasource_secret", "da_datasource_project_rel", "da_datasource",
            "wdata_project_member_role", "wdata_project_role_permission", "wdata_project_role",
            "att_project_user_rel", "att_project")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    private LineageEnd end(long datasourceId, long projectId, String table) {
        return new LineageEnd(datasourceId, projectId, table);
    }

    private LineageRegistration registration(LineageTask task, List<LineageEnd> sources, List<LineageEnd> targets) {
        return new LineageRegistration(tenant, task, sources, targets);
    }

    private long registerAsset(long datasourceId, String table) {
        List<Id> created = assets.register(owner, new RegisterInput(Long.toString(project),
            Long.toString(datasourceId), null, "1", null, null, null, null, null,
            List.of(new RegisterItem(table, null, null))));
        return Long.parseLong(created.get(0).id());
    }

    private int edgeCount() {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM lineage_edge WHERE tenant_id=:tenant",
            new MapSqlParameterSource("tenant", tenant), Integer.class);
        return count == null ? 0 : count;
    }

    @Test
    void registersEdgesAndAnswersOneHopEachWay() {
        long asset = registerAsset(pgDatasource, "customer_%");
        lineage.register(registration(new LineageTask("job_load", "装载中间表", "3"),
            List.of(end(pgDatasource, project, "ods_src")), List.of(end(pgDatasource, project, "customer_%"))));
        lineage.register(registration(new LineageTask("job_publish", "发布宽表", "3"),
            List.of(end(pgDatasource, project, "customer_%")), List.of(end(pgDatasource, project, "dwd_tgt"))));
        // A task on other tables: its edges never show up for this asset.
        lineage.register(registration(new LineageTask("job_other", "别的任务", "1"),
            List.of(end(pgDatasource, project, "a"), end(pgDatasource, project, "b")),
            List.of(end(pgDatasource, project, "c"), end(pgDatasource, project, "d"))));
        assertEquals(6, edgeCount());

        Lineage result = lineageService.lineage(owner, asset, project);
        assertEquals("customer_%", result.table().table());
        assertEquals("fixture", result.table().schema());
        assertEquals("血缘源", result.table().datasourceName());
        assertEquals(1, result.upstream().size());
        assertEquals("ods_src", result.upstream().get(0).table().table());
        assertEquals("job_load", result.upstream().get(0).task().code());
        assertEquals("3", result.upstream().get(0).task().type());
        assertEquals(1, result.downstream().size());
        LineageHop downstream = result.downstream().get(0);
        assertEquals("dwd_tgt", downstream.table().table());
        assertEquals("job_publish", downstream.task().code());
        assertEquals("发布宽表", downstream.task().name());

        // The identity is the datasource domain's: host:port, then the fully qualified table name.
        assertEquals(host + ":" + port + "/" + database + ".fixture.ods_src",
            scalar("SELECT source_node_id FROM lineage_edge WHERE tenant_id=:tenant AND task_code='job_load'"));
    }

    @Test
    void registeringTheSamePairAgainIsOneRowAndRefreshesTheLabels() {
        lineage.register(registration(new LineageTask("job_load", "旧名字", "3"),
            List.of(end(pgDatasource, project, "ods_src")), List.of(end(pgDatasource, project, "customer_%"))));
        assertEquals(1, edgeCount());
        lineage.register(registration(new LineageTask("job_load", "新名字", "3"),
            List.of(end(pgDatasource, project, "ods_src")), List.of(end(pgDatasource, project, "customer_%"))));
        assertEquals(1, edgeCount());
        assertEquals("新名字", scalar("SELECT task_name FROM lineage_edge WHERE tenant_id=:tenant AND task_code='job_load'"));
    }

    @Test
    void aRefusedEndFailsTheWholeRegistrationAndBadInputIsRejected() {
        long elsewhere = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new tech.wdata.project.ProjectModels.ProjectInput("别的项目", "11", null, "1", null))));
        // The datasource is not assigned to the other project: nothing is written.
        assertEquals(404, status(() -> lineage.register(registration(new LineageTask("job_x", "越界", "3"),
            List.of(end(pgDatasource, elsewhere, "ods_src")),
            List.of(end(pgDatasource, project, "customer_%"))))));
        assertEquals(0, edgeCount());
        assertEquals(400, status(() -> lineage.register(registration(new LineageTask("job_x", "类型非法", "9"),
            List.of(end(pgDatasource, project, "ods_src")), List.of(end(pgDatasource, project, "customer_%"))))));
        assertEquals(400, status(() -> lineage.register(registration(new LineageTask("job_x", "没有来源", "3"),
            List.of(), List.of(end(pgDatasource, project, "customer_%"))))));
        assertEquals(400, status(() -> lineage.register(registration(new LineageTask(" ", "编码为空", "3"),
            List.of(end(pgDatasource, project, "ods_src")), List.of(end(pgDatasource, project, "customer_%"))))));
        assertEquals(0, edgeCount());
    }

    @Test
    void theQueryChecksTheAssetPermissionTheProjectAndTheTenant() {
        long asset = registerAsset(pgDatasource, "customer_%");
        // Nothing registered yet: both directions are empty, the table is still labelled.
        Lineage empty = lineageService.lineage(owner, asset, project);
        assertTrue(empty.upstream().isEmpty());
        assertTrue(empty.downstream().isEmpty());

        // Not a member of the project: the datasource domain answers 404, as for discovery.
        assertEquals(404, status(() -> lineageService.lineage(
            new Principal(22, tenant, "test-user", false, union(), "Bearer test", Long.toString(tenant)),
            asset, project)));
        // A member of the project without the asset query permission is refused at the asset;
        // one with it but without the datasource query permission is refused at the datasource domain.
        assertEquals(403, status(() -> lineageService.lineage(member(22, Set.of("da:dataSource:query")), asset, project)));
        assertEquals(403, status(() -> lineageService.lineage(member(23, ASSET), asset, project)));
        // Another tenant cannot see the asset at all.
        assertEquals(404, status(() -> lineageService.lineage(
            new Principal(11, tenant + 1, "test-user", false, union(), "Bearer test", Long.toString(tenant + 1)),
            asset, project)));
        // A project that does not exist.
        assertEquals(404, status(() -> lineageService.lineage(owner, asset, project + 1_000_000)));
    }

    /** The Doris identity has no schema part: host:port/database.table. */
    @Test
    @EnabledIfEnvironmentVariable(named = "WDATA_E2E_DORIS_PASSWORD", matches = ".+")
    void theDorisIdentityIsHostPortDatabaseAndTable() {
        String dorisHost = env("WDATA_E2E_DORIS_HOST");
        int dorisPort = Integer.parseInt(env("WDATA_E2E_DORIS_PORT"));
        String dorisDatabase = env("WDATA_E2E_DORIS_DATABASE");
        long dorisDatasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null,
            "血缘 Doris 源", "Doris", dorisHost, dorisPort, dorisDatabase, dorisDatabase,
            env("WDATA_E2E_DORIS_USERNAME"), env("WDATA_E2E_DORIS_PASSWORD"), "disable", "synthetic", null, "1",
            List.of(Long.toString(project)))));
        lineage.register(registration(new LineageTask("job_doris", "Doris 任务", "4"),
            List.of(end(dorisDatasource, project, "doris_select_rows")),
            List.of(end(dorisDatasource, project, "doris_orders"))));
        assertEquals(dorisHost + ":" + dorisPort + "/" + dorisDatabase + ".doris_select_rows",
            scalar("SELECT source_node_id FROM lineage_edge WHERE tenant_id=:tenant AND task_code='job_doris'"));
        assertEquals(dorisHost + ":" + dorisPort + "/" + dorisDatabase + ".doris_orders",
            scalar("SELECT target_node_id FROM lineage_edge WHERE tenant_id=:tenant AND task_code='job_doris'"));
        assertEquals("Doris", scalar("SELECT source_datasource_type FROM lineage_edge WHERE tenant_id=:tenant "
            + "AND task_code='job_doris'"));
    }

    /** A project member row without a project role, carrying exactly the given platform permissions. */
    private Principal member(long user, Set<String> permissions) {
        jdbc.update("INSERT INTO att_project_user_rel (tenant_id,project_id,user_id,valid_flag,del_flag) "
            + "VALUES (:tenant,:project,:user,'1','0')",
            new MapSqlParameterSource("tenant", tenant).addValue("project", project).addValue("user", user));
        return new Principal(user, tenant, "test-user", false, permissions, "Bearer test", Long.toString(tenant));
    }

    private String scalar(String sql) {
        return jdbc.queryForObject(sql, new MapSqlParameterSource("tenant", tenant), String.class);
    }

    private static Set<String> union() {
        java.util.Set<String> merged = new java.util.HashSet<>(PLATFORM);
        merged.addAll(ASSET);
        return Set.copyOf(merged);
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
