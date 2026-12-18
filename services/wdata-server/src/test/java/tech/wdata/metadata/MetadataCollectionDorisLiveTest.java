package tech.wdata.metadata;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.mysql.cj.jdbc.MysqlDataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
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
import tech.wdata.datasource.DatasourceModels;
import tech.wdata.datasource.DatasourceSecrets;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DorisDatasourceConnector;
import tech.wdata.datasource.PgDatasourceConnector;
import tech.wdata.metadata.MetadataModels.Id;
import tech.wdata.metadata.MetadataModels.Instance;
import tech.wdata.metadata.MetadataModels.InstanceQuery;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectService;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The collection compare against the isolated stack's real Doris: the writer account owns a table
 * that is created, dropped and recreated with a different shape between two runs, so the second
 * run records a 变更 with the new columns. Every credential comes from the runner.
 */
@org.junit.jupiter.api.condition.EnabledIf("enabled")
class MetadataCollectionDorisLiveTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign");
    private static final Set<String> METADATA = Set.of("mc:task:structured:list", "mc:task:structured:query",
        "mc:task:structured:add", "mc:task:structured:edit", "mc:instance:structured:list",
        "mc:instance:structured:log:view");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private final String table = "mc_compare_doris_" + ThreadLocalRandom.current().nextInt(100000, 999999);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private CollectionTaskService service;
    private Principal owner;
    private long project;
    private long task;
    private String writerDatabase;

    static boolean enabled() {
        return System.getenv().keySet().stream().anyMatch(key -> key.startsWith("WDATA_E2E_DORIS_WRITER_"));
    }

    private static String env(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated Doris environment: " + name);
        return value;
    }

    private Connection writer() throws SQLException {
        MysqlDataSource source = new MysqlDataSource();
        source.setServerName(env("WDATA_E2E_DORIS_WRITER_HOST"));
        source.setPortNumber(Integer.parseInt(env("WDATA_E2E_DORIS_WRITER_PORT")));
        source.setDatabaseName(env("WDATA_E2E_DORIS_WRITER_DATABASE"));
        source.setDatabaseTerm("CATALOG");
        source.setSslMode("DISABLED");
        source.setConnectTimeout(3000);
        source.setSocketTimeout(30000);
        return source.getConnection(env("WDATA_E2E_DORIS_WRITER_USERNAME"), env("WDATA_E2E_DORIS_WRITER_PASSWORD"));
    }

    private void createTable(String columnClause) throws SQLException {
        try (Connection connection = writer(); Statement statement = connection.createStatement()) {
            statement.execute("DROP TABLE IF EXISTS `" + writerDatabase + "`.`" + table + "`");
            statement.execute("CREATE TABLE `" + writerDatabase + "`.`" + table + "` (" + columnClause + ")\n"
                + "DUPLICATE KEY(`id`) DISTRIBUTED BY HASH(`id`) BUCKETS 1 PROPERTIES (\"replication_num\"=\"1\")");
        }
    }

    @BeforeEach
    void setup() throws Exception {
        writerDatabase = env("WDATA_E2E_DORIS_WRITER_DATABASE");
        String url = env("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-metadata-doris-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, env("WDATA_TEST_DB_USER"), env("WDATA_TEST_DB_PASSWORD"));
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
        String host = env("WDATA_E2E_DORIS_WRITER_HOST");
        int port = Integer.parseInt(env("WDATA_E2E_DORIS_WRITER_PORT"));
        PgDatasourceConnector connector = new PgDatasourceConnector(host + ":" + port);
        DatasourceService datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
        service = new CollectionTaskService(jdbc, transactions, identity, datasources,
            new CollectionRunner(jdbc, transactions, datasources));
        project = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new tech.wdata.project.ProjectModels.ProjectInput("多oris比对", "11", null, "1", null))));
        long datasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null, "多oris比对源",
            "Doris", host, port, writerDatabase, writerDatabase, env("WDATA_E2E_DORIS_WRITER_USERNAME"),
            env("WDATA_E2E_DORIS_WRITER_PASSWORD"), "disable", "synthetic", null, "1",
            List.of(Long.toString(project)))));
        task = Long.parseLong(service.create(owner, project, new MetadataModels.TaskInput("多oris比对任务",
            Long.toString(datasource), "2", null, null, null, null)).id());
    }

    @AfterEach
    void cleanup() throws Exception {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (int i = 0; i < 100; i++) {
            Long running = jdbc.queryForObject(
                "SELECT count(*) FROM mc_task_instance WHERE tenant_id IN (:tenants) AND status='1'",
                tenants, Long.class);
            if (running == null || running == 0) break;
            Thread.sleep(100);
        }
        for (String name : List.of("mc_column_log", "mc_column", "mc_table_log", "mc_table", "mc_db",
            "mc_task_instance_log", "mc_task_instance", "mc_task_scope", "mc_task", "wdata_datasource_secret",
            "da_datasource_project_rel", "da_datasource", "wdata_project_member_role", "wdata_project_role_permission",
            "wdata_project_role", "att_project_user_rel", "att_project")) {
            jdbc.update("DELETE FROM " + name + " WHERE tenant_id IN (:tenants)", tenants);
        }
        try (Connection connection = writer(); Statement statement = connection.createStatement()) {
            statement.execute("DROP TABLE IF EXISTS `" + writerDatabase + "`.`" + table + "`");
        }
    }

    @Test
    void compareRecordsTheChangedShapeBetweenTwoRuns() throws Exception {
        createTable("`id` INT NOT NULL, `amount` DECIMAL(10,2)");
        runAndAwait();
        String tableId = scalar("SELECT id FROM mc_table WHERE tenant_id=:tenant AND table_name=:name",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class);
        assertEquals(2, count("SELECT count(*) FROM mc_column WHERE tenant_id=:tenant AND table_id=:table "
            + "AND del_flag='0'", new MapSqlParameterSource("tenant", tenant).addValue("table", Long.parseLong(tableId))));
        assertEquals("新增", scalar("SELECT update_type FROM mc_table_log WHERE tenant_id=:tenant AND table_name=:name",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class));

        // The writer cannot ALTER; drop and recreate with a different shape: the compare sees 变更.
        createTable("`id` INT NOT NULL, `amount` DECIMAL(10,2), `remark` VARCHAR(40)");
        runAndAwait();
        assertEquals(3, count("SELECT count(*) FROM mc_column WHERE tenant_id=:tenant AND table_id=:table "
            + "AND del_flag='0'", new MapSqlParameterSource("tenant", tenant).addValue("table", Long.parseLong(tableId))));
        assertEquals("2", scalar("SELECT version FROM mc_table WHERE tenant_id=:tenant AND table_name=:name",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class));
        List<String> tableLogs = jdbc.queryForList("SELECT 'v' || version || ':' || update_type || ':' "
            + "|| update_msg FROM mc_table_log WHERE tenant_id=:tenant AND table_name=:name ORDER BY id",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class);
        assertTrue(tableLogs.stream().anyMatch(row -> row.contains("变更")),
            "变更 log missing; version=" + scalar("SELECT version FROM mc_table WHERE tenant_id=:tenant "
                + "AND table_name=:name", new MapSqlParameterSource("tenant", tenant).addValue("name", table),
                String.class) + "; logs=" + tableLogs);
        List<String> columnLogs = jdbc.queryForList("SELECT column_name || ':' || update_type FROM mc_column_log "
            + "WHERE tenant_id=:tenant AND table_id=:table",
            new MapSqlParameterSource("tenant", tenant).addValue("table", Long.parseLong(tableId)), String.class);
        assertTrue(columnLogs.stream().anyMatch(row -> row.startsWith("remark:") && row.endsWith("新增")),
            "remark log missing; actual logs=" + columnLogs);
        Instance second = lastInstance();
        assertEquals(1, second.updateCount());
        assertEquals(0, second.addCount());
    }

    private void runAndAwait() throws Exception {
        service.run(owner, project, task);
        for (int i = 0; i < 150; i++) {
            Instance instance = lastInstance();
            if (!"1".equals(instance.status())) {
                assertEquals("9", instance.status(), instance.failCause());
                return;
            }
            Thread.sleep(200);
        }
        throw new IllegalStateException("instance did not settle");
    }

    private Instance lastInstance() {
        List<Instance> list = service.instances(owner, new InstanceQuery(Long.toString(task), 1, 1)).list();
        assertTrue(!list.isEmpty());
        return list.get(0);
    }

    private String scalar(String sql, MapSqlParameterSource args, Class<String> type) {
        return jdbc.queryForObject(sql, args, type);
    }

    private int count(String sql, MapSqlParameterSource args) {
        Long value = jdbc.queryForObject(sql, args, Long.class);
        return value == null ? 0 : value.intValue();
    }

    private static Set<String> union() {
        java.util.Set<String> merged = new java.util.HashSet<>(PLATFORM);
        merged.addAll(METADATA);
        return Set.copyOf(merged);
    }
}
