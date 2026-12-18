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
import tech.wdata.asset.AssetModels.Asset;
import tech.wdata.asset.AssetModels.AssetColumn;
import tech.wdata.asset.AssetModels.AssetQuery;
import tech.wdata.asset.AssetModels.ColumnInput;
import tech.wdata.asset.AssetModels.Id;
import tech.wdata.asset.AssetModels.RegisterInput;
import tech.wdata.asset.AssetModels.RegisterItem;
import tech.wdata.datasource.DatasourceModels;
import tech.wdata.datasource.DatasourceSecrets;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DorisDatasourceConnector;
import tech.wdata.datasource.PgDatasourceConnector;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectService;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/**
 * Asset registration and the catalog against the isolated PostgreSQL with the migrations and the
 * real PostgreSQL source: the row count rides the read-only query entry, the column snapshot rides
 * discovery, and each asset carries one project relation. Tenant rows are cleaned per class.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class AssetPostgresTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign");
    private static final Set<String> ASSET = Set.of("da:asset:list", "da:asset:query", "da:asset:add",
        "da:asset:edit", "da:assetColumn:list", "da:assetColumn:query", "da:assetColumn:edit");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private AssetService service;
    private Principal owner;
    private long project;
    private long datasource;
    private long dbId;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-asset-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        owner = new Principal(11, tenant, "test-user", false, union(), "Bearer test", Long.toString(tenant));
        ProjectAccess access = new ProjectAccess(jdbc, new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        ProjectService projects = new ProjectService(jdbc, identity, access,
            new tech.wdata.project.ProjectRoleService(jdbc, access, identity),
            new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        String host = env("WDATA_TEST_SOURCE_HOST");
        int port = Integer.parseInt(env("WDATA_TEST_SOURCE_PORT"));
        PgDatasourceConnector connector = new PgDatasourceConnector(host + ":" + port);
        DatasourceService datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
        service = new AssetService(jdbc, transactions, datasources);
        project = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new tech.wdata.project.ProjectModels.ProjectInput("资产测试", "11", null, "1", null))));
        datasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null, "资产源", "PostgreSQL",
            host, port, env("WDATA_TEST_SOURCE_DATABASE"), "fixture", env("WDATA_TEST_SOURCE_USER"),
            env("WDATA_TEST_SOURCE_PASSWORD"), "disable", "synthetic", null, "1",
            List.of(Long.toString(project)))));
        jdbc.update("INSERT INTO mc_db (tenant_id,datasource_id,db_type,db_name,schema_name) "
            + "VALUES (:tenant,77,'PostgreSQL','wi18_biz','wdata')", new MapSqlParameterSource("tenant", tenant));
        dbId = jdbc.queryForObject("SELECT id FROM mc_db WHERE tenant_id=:tenant AND db_name='wi18_biz'",
            new MapSqlParameterSource("tenant", tenant), Long.class);
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (String table : List.of("da_asset_column", "da_asset_project_rel", "da_asset", "mc_db",
            "wdata_datasource_secret", "da_datasource_project_rel", "da_datasource",
            "wdata_project_member_role", "wdata_project_role_permission", "wdata_project_role",
            "att_project_user_rel", "att_project")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    private RegisterInput input(String tableName) {
        return new RegisterInput(Long.toString(project), Long.toString(datasource), null, "1", null, null, null,
            null, "批量登记", List.of(new RegisterItem(tableName, null, "注册注释")));
    }

    @Test
    void registerCountsRowsSnapshotsColumnsAndLinksTheProject() {
        List<Id> created = service.register(owner, input("customer_%"));
        assertEquals(1, created.size());
        Asset asset = service.get(owner, Long.parseLong(created.get(0).id()));
        assertEquals("customer_%", asset.tableName());
        assertEquals("customer_%", asset.name());
        assertEquals("注册注释", asset.tableComment());
        assertTrue(asset.dataCount() != null && asset.dataCount() >= 3, "row count via the query entry: " + asset.dataCount());
        assertEquals("PostgreSQL", scalarNamed("SELECT datasource_type FROM da_asset WHERE id=:id",
            Long.parseLong(created.get(0).id())));
        assertEquals(3, asset.fieldCount());
        List<AssetColumn> columns = service.columns(owner, Long.parseLong(created.get(0).id()));
        assertEquals(3, columns.size());
        assertEquals("id", columns.get(0).columnName());
        assertEquals("1", columns.get(0).pkFlag());
        // Registering the same table again is a 409 on the identity index.
        assertEquals(409, status(() -> service.register(owner, input("customer_%"))));
        // The project relation points at the registering project.
        assertEquals(Long.toString(project), scalar("SELECT project_id::text FROM da_asset_project_rel "
            + "WHERE tenant_id=:tenant", tenant));
    }

    @Test
    void listFiltersDetailEditAndColumnEditCheckPermissions() {
        List<Id> created = service.register(owner, input("customer_%"));
        long assetId = Long.parseLong(created.get(0).id());
        assertEquals(1, service.list(owner, new AssetQuery(null, null, null, null, 1, 12, null)).total());
        assertEquals(1, service.list(owner, new AssetQuery("customer", null, null, null, 1, 12, null)).total());
        assertEquals(0, service.list(owner, new AssetQuery(null, "1", null, null, 1, 12, null)).total());
        assertEquals(1, service.list(owner, new AssetQuery(null, null, "1", null, 1, 12, null)).total());
        assertEquals(400, status(() -> service.list(owner, new AssetQuery(null, null, null, null, 1, 12, "x,asc"))));
        // Editing the asset's own fields and a column snapshot.
        service.update(owner, assetId, new AssetModels.AssetInput("客户表资产", null, "2", null, null, null, null, "改过的描述"));
        assertEquals("客户表资产", service.get(owner, assetId).name());
        long columnId = Long.parseLong(jdbc.queryForObject(
            "SELECT id FROM da_asset_column WHERE tenant_id=:tenant LIMIT 1",
            new MapSqlParameterSource("tenant", tenant), String.class));
        service.updateColumn(owner, columnId, new ColumnInput("客户编号", "0", "1", "42", "备注"));
        AssetColumn column = service.columns(owner, assetId).get(0);
        assertEquals("客户编号", column.columnComment());
        assertEquals("1", column.pkFlag());
        assertEquals("42", column.dataElemId());
        // Permissions: a caller without the asset permissions is refused everywhere.
        Principal stranger = new Principal(11, tenant, "test-user", false, PLATFORM, "Bearer test",
            Long.toString(tenant));
        assertEquals(403, status(() -> service.list(stranger, new AssetQuery(null, null, null, null, 1, 12, null))));
        assertEquals(403, status(() -> service.get(stranger, assetId)));
        assertEquals(403, status(() -> service.register(stranger, input("customer_%"))));
        Principal noColumnEdit = new Principal(11, tenant, "test-user", false,
            Set.of("da:asset:list", "da:asset:query", "da:asset:add", "da:asset:edit"), "Bearer test",
            Long.toString(tenant));
        assertEquals(403, status(() -> service.updateColumn(noColumnEdit, columnId,
            new ColumnInput(null, null, null, null, null))));
        // Another tenant's asset is invisible.
        Principal other = new Principal(11, tenant + 1, "test-user", false, union(), "Bearer test",
            Long.toString(tenant + 1));
        assertEquals(404, status(() -> service.get(other, assetId)));
    }

    private String scalar(String sql, long tenant) {
        return jdbc.queryForObject(sql, new MapSqlParameterSource("tenant", tenant), String.class);
    }

    private String scalarNamed(String sql, long id) {
        return jdbc.queryForObject(sql, new MapSqlParameterSource("id", id), String.class);
    }

    private static String env(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated environment: " + name);
        return value;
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
