package tech.wdata.metadata;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.DriverManager;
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
 * The collection compare against the isolated stack's real PostgreSQL: two runs with a table
 * changed in between (comment changed, column added), then the table dropped. Versions, logs and
 * logical deletes follow the compare contract in docs/design/metadata-management.md. The test
 * creates and drops its own table in the fixture schema; every credential comes from the runner.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_SOURCE_PASSWORD", matches = ".+")
class MetadataCollectionComparePostgresTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign");
    private static final Set<String> METADATA = Set.of("mc:task:structured:list", "mc:task:structured:query",
        "mc:task:structured:add", "mc:task:structured:edit", "mc:instance:structured:list",
        "mc:instance:structured:log:view");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private final String table = "mc_compare_pg_" + ThreadLocalRandom.current().nextInt(100000, 999999);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private CollectionTaskService service;
    private Principal owner;
    private long project;
    private long datasource;
    private long task;

    private Connection source() throws Exception {
        return DriverManager.getConnection(
            "jdbc:postgresql://" + System.getenv("WDATA_TEST_SOURCE_HOST") + ":" + System.getenv("WDATA_TEST_SOURCE_PORT")
                + "/" + System.getenv("WDATA_TEST_SOURCE_DATABASE"),
            System.getenv("WDATA_TEST_SOURCE_USER"), System.getenv("WDATA_TEST_SOURCE_PASSWORD"));
    }

    @BeforeEach
    void setup() throws Exception {
        String url = env("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-metadata-compare-test";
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
        String host = env("WDATA_TEST_SOURCE_HOST");
        int port = Integer.parseInt(env("WDATA_TEST_SOURCE_PORT"));
        PgDatasourceConnector connector = new PgDatasourceConnector(host + ":" + port);
        DatasourceService datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
        service = new CollectionTaskService(jdbc, transactions, identity, datasources,
            new CollectionRunner(jdbc, transactions, datasources));
        project = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new tech.wdata.project.ProjectModels.ProjectInput("比对测试", "11", null, "1", null))));
        datasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null, "比对源", "PostgreSQL",
            host, port, env("WDATA_TEST_SOURCE_DATABASE"), "fixture", env("WDATA_TEST_SOURCE_USER"),
            env("WDATA_TEST_SOURCE_PASSWORD"), "disable", "synthetic", null, "1", List.of(Long.toString(project)))));
        try (Connection connection = source(); Statement statement = connection.createStatement()) {
            statement.execute("DROP TABLE IF EXISTS fixture.\"" + table + "\"");
            statement.execute("CREATE TABLE fixture.\"" + table + "\" (id BIGINT, note VARCHAR(50))");
            statement.execute("COMMENT ON TABLE fixture.\"" + table + "\" IS '第一版注释'");
            statement.execute("COMMENT ON COLUMN fixture.\"" + table + "\".note IS '第一版字段注释'");
        }
        task = Long.parseLong(service.create(owner, project, new MetadataModels.TaskInput("比对任务",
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
        try (Connection connection = source(); Statement statement = connection.createStatement()) {
            statement.execute("DROP TABLE IF EXISTS fixture.\"" + table + "\"");
        }
    }

    @Test
    void comparePersistsVersionsAndLogsAcrossTwoRunsAndADrop() throws Exception {
        runAndAwait();
        assertEquals("1", scalar("SELECT version FROM mc_table WHERE tenant_id=:tenant AND table_name=:name",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class));
        assertEquals("第一版注释", scalar("SELECT table_comment FROM mc_table WHERE tenant_id=:tenant AND table_name=:name",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class));
        assertEquals(2, count("SELECT count(*) FROM mc_column WHERE tenant_id=:tenant "
            + "AND table_id=(SELECT id FROM mc_table WHERE tenant_id=:tenant AND table_name=:name)",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table)));
        assertEquals("新增", scalar("SELECT update_type FROM mc_table_log WHERE tenant_id=:tenant "
            + "AND table_name=:name", new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class));

        // Between the two runs: change the table comment and one column comment, and add a column.
        try (Connection connection = source(); Statement statement = connection.createStatement()) {
            statement.execute("COMMENT ON TABLE fixture.\"" + table + "\" IS '第二版注释'");
            statement.execute("COMMENT ON COLUMN fixture.\"" + table + "\".note IS '第二版字段注释'");
            statement.execute("ALTER TABLE fixture.\"" + table + "\" ADD COLUMN extra INTEGER");
        }
        runAndAwait();
        assertEquals("2", scalar("SELECT version FROM mc_table WHERE tenant_id=:tenant AND table_name=:name",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class));
        assertEquals("第二版注释", scalar("SELECT table_comment FROM mc_table WHERE tenant_id=:tenant AND table_name=:name",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class));
        assertEquals(1, count("SELECT count(*) FROM mc_table_log WHERE tenant_id=:tenant AND table_name=:name "
            + "AND update_type='变更'", new MapSqlParameterSource("tenant", tenant).addValue("name", table)));
        String tableId = scalar("SELECT id FROM mc_table WHERE tenant_id=:tenant AND table_name=:name",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class);
        assertEquals("2", scalar("SELECT version FROM mc_column WHERE tenant_id=:tenant AND table_id=:table "
            + "AND column_name='note'", new MapSqlParameterSource("tenant", tenant).addValue("table", Long.parseLong(tableId)),
            String.class));
        assertEquals("第二版字段注释", scalar("SELECT column_comment FROM mc_column WHERE tenant_id=:tenant "
            + "AND table_id=:table AND column_name='note'",
            new MapSqlParameterSource("tenant", tenant).addValue("table", Long.parseLong(tableId)), String.class));
        assertEquals("1", scalar("SELECT version FROM mc_column WHERE tenant_id=:tenant AND table_id=:table "
            + "AND column_name='extra'", new MapSqlParameterSource("tenant", tenant).addValue("table", Long.parseLong(tableId)),
            String.class));
        assertEquals(1, count("SELECT count(*) FROM mc_column_log WHERE tenant_id=:tenant AND table_id=:table "
            + "AND update_type='变更'", new MapSqlParameterSource("tenant", tenant).addValue("table", Long.parseLong(tableId))));
        Instance second = lastInstance();
        assertEquals(1, second.updateCount());
        assertEquals(0, second.addCount());

        // The table disappears on the source; the next run deletes the metadata logically.
        try (Connection connection = source(); Statement statement = connection.createStatement()) {
            statement.execute("DROP TABLE fixture.\"" + table + "\"");
        }
        runAndAwait();
        assertEquals("1", scalar("SELECT del_flag FROM mc_table WHERE tenant_id=:tenant AND table_name=:name",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class));
        assertEquals("删除", scalar("SELECT update_type FROM mc_table_log WHERE tenant_id=:tenant "
            + "AND table_name=:name ORDER BY id DESC LIMIT 1",
            new MapSqlParameterSource("tenant", tenant).addValue("name", table), String.class));
        assertEquals(0, count("SELECT count(*) FROM mc_column WHERE tenant_id=:tenant AND table_id=:table "
            + "AND del_flag='0'", new MapSqlParameterSource("tenant", tenant).addValue("table", Long.parseLong(tableId))));
        Instance third = lastInstance();
        assertEquals(1, third.delCount());
        // The fixture schema still holds the runner's own table, so the discovery total is one.
        assertEquals(1, third.totalCount());
    }

    private void runAndAwait() throws Exception {
        service.run(owner, project, task);
        for (int i = 0; i < 100; i++) {
            Instance instance = lastInstance();
            if (!"1".equals(instance.status())) {
                List<String> logs = service.instances(owner, new InstanceQuery(Long.toString(task), 1, 1)).list()
                    .stream().findFirst().map(Instance::id).map(id -> {
                        try {
                            return service.logs(owner, Long.parseLong(id)).stream()
                                .map(log -> log.content()).toList();
                        } catch (RuntimeException ex) {
                            return List.of("logs unavailable");
                        }
                    }).orElse(List.of());
                assertEquals("9", instance.status(), instance.failCause() + " :: logs=" + logs);
                return;
            }
            Thread.sleep(100);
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

    private static String env(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated environment: " + name);
        return value;
    }

    private static Set<String> union() {
        java.util.Set<String> merged = new java.util.HashSet<>(PLATFORM);
        merged.addAll(METADATA);
        return Set.copyOf(merged);
    }
}
