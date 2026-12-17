package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.mysql.cj.jdbc.MysqlDataSource;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.datasource.DorisDatasourceConnector;
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.datasource.DatasourceSecrets;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.PgDatasourceConnector;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.modeling.ModelingModels.Materialization;
import tech.wdata.modeling.ModelingModels.MaterializationInput;
import tech.wdata.modeling.ModelingModels.ModelColumnInput;
import tech.wdata.modeling.ModelingModels.ModelInput;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectRoleService;
import tech.wdata.project.ProjectService;
import tech.wdata.scheduler.JdbcSchedulerProjectLinks;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The materialization chain against the isolated stack's real Doris: the real datasource service with the
 * real Doris connector, the real modeling services and a PostgreSQL with the migrations. Every account and
 * database comes from the runner through the environment.
 */
@org.junit.jupiter.api.condition.EnabledIf("enabled")
class ModelingMaterializationDorisLiveTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query", "att:project:remove",
        "att:project:project:add", "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit",
        "da:dataSource:remove", "da:dataSource:test", "da:dataSource:assign", "dp:model:list", "dp:model:query",
        "dp:model:add", "dp:model:edit", "dp:model:modelcolumn:list", "dp:model:modelcolumn:add",
        "dp:releaseModel:list");

    /** The tables this class builds in Doris. */
    private static final List<String> DORIS_TABLES = List.of("dwd_live_order", "dwd_shared_name", "dwd_denied_order",
        "dwd_twice");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private ProjectService projects;
    private DatasourceService datasources;
    private ModelMaterializationService materialization;
    private ModelService models;
    private ModelColumnService columns;
    private DorisDatasourceConnector connector;
    private ConnectionInfo writer;
    private String writerPassword;

    static boolean enabled() {
        String selection = System.getProperty("test", "");
        return selection.contains("ModelingMaterializationDorisLiveTest")
            || System.getenv().keySet().stream().anyMatch(key -> key.startsWith("WDATA_E2E_DORIS_WRITER_"));
    }

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated Doris environment: " + name);
        return value;
    }

    @BeforeEach
    void setup() {
        assertEquals("127.0.0.1", required("WDATA_E2E_DORIS_WRITER_HOST"));
        int port = Integer.parseInt(required("WDATA_E2E_DORIS_WRITER_PORT"));
        String database = required("WDATA_E2E_DORIS_WRITER_DATABASE");
        writer = new ConnectionInfo("127.0.0.1", port, database, required("WDATA_E2E_DORIS_WRITER_USERNAME"), "disable");
        writerPassword = required("WDATA_E2E_DORIS_WRITER_PASSWORD");
        connector = new DorisDatasourceConnector(new PgDatasourceConnector("127.0.0.1:" + port));

        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-modeling-live-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        SchedulerProjectLinks links = new JdbcSchedulerProjectLinks(jdbc);
        ProjectAccess access = new ProjectAccess(jdbc, links);
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        projects = new ProjectService(jdbc, identity, access, new ProjectRoleService(jdbc, access, identity), links);
        datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8))),
            new PgDatasourceConnector("127.0.0.1:" + port), connector);
        materialization = new ModelMaterializationService(jdbc, datasources, transactions);
        models = new ModelService(jdbc);
        columns = new ModelColumnService(jdbc);
    }

    @AfterEach
    void cleanup() throws SQLException {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        for (String table : List.of("dp_model_materialized", "dp_model_column", "dp_model", "dm_theme_domain",
                "dm_category", "dm_data_layer", "wdata_datasource_secret", "da_datasource", "att_project_user_rel",
                "att_project")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
        dropDorisTables();
    }

    /**
     * The tables must not outlive a test: the runner runs this class again on its own after {@code mvn verify},
     * in the same Doris, and a table left behind would turn the next attempt into「已存在」.
     */
    private void dropDorisTables() throws SQLException {
        MysqlDataSource source = new MysqlDataSource();
        source.setServerName(writer.host());
        source.setPortNumber(writer.port());
        source.setDatabaseName(writer.database());
        source.setDatabaseTerm("CATALOG");
        source.setSslMode("DISABLED");
        source.setConnectTimeout(3000);
        source.setSocketTimeout(5000);
        try (Connection connection = source.getConnection(writer.username(), writerPassword);
             Statement statement = connection.createStatement()) {
            for (String table : DORIS_TABLES) {
                statement.execute("DROP TABLE IF EXISTS `" + writer.database() + "`.`" + table + "`");
            }
        }
    }

    @Test
    void carriesAModelIntoDorisVerifiesItsColumnsAndPublishesIt() {
        long project = project(tenant, 11);
        long datasource = datasource(tenant, 11, writer, writerPassword, project);
        long model = model(tenant, 11, "dwd_live_order");
        long record = materialization.create(principal(11, tenant),
            new MaterializationInput(Long.toString(model), Long.toString(datasource), project));
        Materialization settled = materialization.get(principal(11, tenant), record);
        String reported = connector.tables(writer, writerPassword, writer.database()).stream()
            .filter(t -> t.name().equals("dwd_live_order")).findFirst()
            .map(t -> connector.columns(writer, writerPassword, writer.database(), "dwd_live_order").stream()
                .map(c -> c.name() + ":" + c.type() + ":nullable=" + c.nullable()).toList().toString())
            .orElse("table absent");
        assertEquals("3", settled.status(), settled.message() + " :: Doris reports " + reported);
        assertEquals("建表语句已执行，列核对一致", settled.message());

        // The table is really there, with the columns and types the statement promised.
        List<String> tables = connector.tables(writer, writerPassword, writer.database()).stream()
            .map(PgDatasourceConnector.TableInfo::name).toList();
        assertTrue(tables.contains("dwd_live_order"), tables.toString());
        List<ColumnInfo> live = connector.columns(writer, writerPassword, writer.database(), "dwd_live_order");
        assertEquals(List.of("order_id", "amount", "remark", "created_at"),
            live.stream().map(ColumnInfo::name).toList(), live.toString());
        // The driver reports the bare type name; precision and scale ride in separate columns.
        assertEquals("bigint", live.get(0).type().toLowerCase());
        assertEquals("decimal", live.get(1).type().toLowerCase());
        assertEquals(10, live.get(1).size());
        assertEquals(2, live.get(1).scale());
        assertEquals("varchar", live.get(2).type().toLowerCase());
        assertEquals(50, live.get(2).size());
        assertEquals("datetime", live.get(3).type().toLowerCase());
        assertFalse(live.get(0).nullable());
        assertTrue(live.get(1).nullable());

        Map<String, Object> published = jdbc.queryForMap("SELECT status, datasource_id FROM dp_model "
            + "WHERE tenant_id=:tenant AND id=:id", new MapSqlParameterSource("tenant", tenant).addValue("id", model));
        assertEquals("1", published.get("status"));
        assertEquals(datasource, ((Number) published.get("datasource_id")).longValue());

        // The same model cannot get a second record on that datasource.
        assertEquals(409, status(() -> materialization.create(principal(11, tenant),
            new MaterializationInput(Long.toString(model), Long.toString(datasource), project))));
    }

    @Test
    void anotherTenantMeetingTheSameTableOnlyGetsAlreadyExists() {
        long firstProject = project(tenant, 11);
        long firstDatasource = datasource(tenant, 11, writer, writerPassword, firstProject);
        long firstModel = model(tenant, 11, "dwd_shared_name");
        assertEquals("3", materialization.get(principal(11, tenant), materialization.create(principal(11, tenant),
            new MaterializationInput(Long.toString(firstModel), Long.toString(firstDatasource), firstProject))).status());

        // Tenant two registered the same physical database as its own datasource.
        long tenant2 = tenant + 1;
        long secondProject = project(tenant2, 22);
        long secondDatasource = datasource(tenant2, 22, writer, writerPassword, secondProject);
        long secondModel = model(tenant2, 22, "dwd_shared_name");
        Materialization second = materialization.get(principal(22, tenant2), materialization.create(principal(22, tenant2),
            new MaterializationInput(Long.toString(secondModel), Long.toString(secondDatasource), secondProject)));
        assertEquals("5", second.status(), second.message());
        assertEquals("0", modelStatus(tenant2, secondModel));
        assertNull(jdbc.queryForObject("SELECT datasource_id FROM dp_model WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", tenant2).addValue("id", secondModel), Long.class));
    }

    @Test
    void anAccountWithoutCreatePrivilegeFailsWithoutLeakingAnything() {
        long project = project(tenant, 11);
        // The viewer sees the database and its tables but may not create tables.
        String readerPassword = required("WDATA_E2E_DORIS_VIEWER_PASSWORD");
        ConnectionInfo reader = new ConnectionInfo("127.0.0.1", writer.port(), writer.database(),
            required("WDATA_E2E_DORIS_VIEWER_USERNAME"), "disable");
        long datasource = datasource(tenant, 11, reader, readerPassword, project);
        long model = model(tenant, 11, "dwd_denied_order");
        Materialization failed = materialization.get(principal(11, tenant), materialization.create(principal(11, tenant),
            new MaterializationInput(Long.toString(model), Long.toString(datasource), project)));
        assertEquals("4", failed.status(), failed.message());
        assertEquals("数据源账号没有执行建表的权限", failed.message());
        assertFalse(failed.message().contains(reader.username()));
        assertFalse(failed.message().contains(readerPassword));
        assertFalse(failed.message().contains(writerPassword));
        assertEquals("0", modelStatus(tenant, model));
        assertFalse(connector.tables(writer, writerPassword, writer.database()).stream()
            .map(PgDatasourceConnector.TableInfo::name).toList().contains("dwd_denied_order"));
    }

    @Test
    void creatingTheSameTableTwiceIsRefusedAsAlreadyThere() {
        String ddl = "CREATE TABLE `" + writer.database() + "`.`dwd_twice` (\n  `id` BIGINT NOT NULL\n"
            + ") ENGINE=OLAP\nDUPLICATE KEY(`id`)\nDISTRIBUTED BY HASH(`id`) BUCKETS 1\n"
            + "PROPERTIES (\"replication_num\" = \"1\")";
        DorisDatasourceConnector.Execution first = connector.executeCreateTable(writer, writerPassword, ddl);
        assertEquals(DorisDatasourceConnector.Outcome.DONE, first.outcome(), first.reason());
        DorisDatasourceConnector.Execution second = connector.executeCreateTable(writer, writerPassword, ddl);
        assertEquals(DorisDatasourceConnector.Outcome.REFUSED, second.outcome());
        assertEquals("目标表已存在", second.reason());
        // A statement that names another database than the connection's is refused by the server as well.
        DorisDatasourceConnector.Execution elsewhere = connector.executeCreateTable(writer, writerPassword,
            ddl.replace("`" + writer.database() + "`.", "`wi18_doris`."));
        assertEquals(DorisDatasourceConnector.Outcome.REFUSED, elsewhere.outcome());
        assertFalse(elsewhere.reason().contains(writer.username()));
    }

    private long project(long owner, long user) {
        Principal principal = principal(user, owner);
        return Long.parseLong(transactions.execute(status -> projects.create(principal,
            new ProjectInput("物化测试", Long.toString(user), null, "1", null))));
    }

    private long datasource(long owner, long user, ConnectionInfo account, String password, long project) {
        String id = datasources.create(principal(user, owner), new Input(null, "分析库-" + user, "Doris",
            account.host(), account.port(), account.database(), account.database(), account.username(), password,
            "disable", "synthetic", null, "1", List.of(Long.toString(project))));
        return Long.parseLong(id);
    }

    private long model(long owner, long user, String name) {
        Principal principal = principal(user, owner);
        jdbc.update("INSERT INTO dm_category (tenant_id,code,name) VALUES (:tenant,'trade','交易')",
            new MapSqlParameterSource("tenant", owner));
        long layer = jdbc.queryForObject("INSERT INTO dm_data_layer (tenant_id,name,eng_name,owner_user_id) "
            + "VALUES (:tenant,'应用层','ads',:user) RETURNING id",
            new MapSqlParameterSource("tenant", owner).addValue("user", user), Long.class);
        long theme = jdbc.queryForObject("INSERT INTO dm_theme_domain (tenant_id,code,name,eng_name,owner_user_id,"
            + "data_layer_id) VALUES (:tenant,'A01','销售','sales',:user,:layer) RETURNING id",
            new MapSqlParameterSource("tenant", owner).addValue("user", user).addValue("layer", layer), Long.class);
        long model = models.create(principal, new ModelInput(name, name, "trade", "4", "1", null, null, null,
            null, null, null, null, null, Long.toString(theme)));
        columns.add(principal, model, new ModelColumnInput("order_id", "主键", "BIGINT", null, null, null, "1", "1", 1,
            null, "1", null));
        columns.add(principal, model, new ModelColumnInput("amount", "金额", "DECIMAL", 10, 2, null, "0", "0", 2,
            null, "1", null));
        columns.add(principal, model, new ModelColumnInput("remark", "备注", "VARCHAR", 50, null, null, "0", "0", 3,
            null, "1", null));
        columns.add(principal, model, new ModelColumnInput("created_at", "创建时间", "DATETIME", null, null, null,
            "0", "0", 4, null, "1", null));
        return model;
    }

    private String modelStatus(long owner, long model) {
        return jdbc.queryForObject("SELECT status FROM dp_model WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", owner).addValue("id", model), String.class);
    }

    private static Principal principal(long user, long owner) {
        return new Principal(user, owner, "test-user", false, PLATFORM, "Bearer test", Long.toString(owner));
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
