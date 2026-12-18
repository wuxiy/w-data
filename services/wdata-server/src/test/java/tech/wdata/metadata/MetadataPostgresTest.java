package tech.wdata.metadata;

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
import org.springframework.dao.DataIntegrityViolationException;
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
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.metadata.MetadataModels.Id;
import tech.wdata.metadata.MetadataModels.Instance;
import tech.wdata.metadata.MetadataModels.InstanceQuery;
import tech.wdata.metadata.MetadataModels.Page;
import tech.wdata.metadata.MetadataModels.ScopeInput;
import tech.wdata.metadata.MetadataModels.Task;
import tech.wdata.metadata.MetadataModels.TaskInput;
import tech.wdata.metadata.MetadataModels.TaskQuery;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectService;
import tech.wdata.scheduler.JdbcSchedulerProjectLinks;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/**
 * Collection tasks and their instances against the isolated PostgreSQL with the migrations; the
 * trigger walks the real datasource domain with a real PostgreSQL source, so the asynchronous run
 * records the discovered database like a live collection does. Tenant rows are cleaned per class.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class MetadataPostgresTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign");
    private static final Set<String> METADATA = Set.of("mc:task:structured:list", "mc:task:structured:query",
        "mc:task:structured:add", "mc:task:structured:edit", "mc:instance:structured:list",
        "mc:instance:structured:log:view");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private CollectionTaskService service;
    private IdentityClient identity;
    private Principal owner;
    private long project;
    private long datasource;
    private String sourcePassword;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-metadata-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        ProjectAccess access = new ProjectAccess(jdbc, schedulerLinks());
        ProjectService projects = new ProjectService(jdbc, identity, access,
            new tech.wdata.project.ProjectRoleService(jdbc, access, identity), schedulerLinks());
        String sourceHost = System.getenv("WDATA_TEST_SOURCE_HOST");
        int sourcePort = Integer.parseInt(System.getenv("WDATA_TEST_SOURCE_PORT"));
        sourcePassword = System.getenv("WDATA_TEST_SOURCE_PASSWORD");
        PgDatasourceConnector connector = new PgDatasourceConnector(sourceHost + ":" + sourcePort);
        DatasourceService datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
        CollectionRunner runner = new CollectionRunner(jdbc, transactions, datasources);
        service = new CollectionTaskService(jdbc, transactions, identity, datasources, runner);
        owner = principal(11);
        project = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new tech.wdata.project.ProjectModels.ProjectInput("采集测试", "11", null, "1", null))));
        datasource = Long.parseLong(datasources.create(principal(11), new DatasourceModels.Input(null,
            "采集源-11", "PostgreSQL", sourceHost, sourcePort, System.getenv("WDATA_TEST_SOURCE_DATABASE"),
            "fixture", System.getenv("WDATA_TEST_SOURCE_USER"), sourcePassword, "disable", "synthetic", null, "1",
            List.of(Long.toString(project)))));
    }

    private SchedulerProjectLinks schedulerLinks() {
        return new JdbcSchedulerProjectLinks(jdbc);
    }

    @AfterEach
    void cleanup() throws Exception {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // An in-flight asynchronous run still writes instance rows and logs; let it settle first.
        for (int i = 0; i < 100; i++) {
            Long running = jdbc.queryForObject(
                "SELECT count(*) FROM mc_task_instance WHERE tenant_id IN (:tenants) AND status='1'",
                tenants, Long.class);
            if (running == null || running == 0) break;
            Thread.sleep(100);
        }
        for (String table : List.of("mc_task_instance_log", "mc_task_instance", "mc_task_scope", "mc_task",
            "mc_column_log", "mc_column", "mc_table_log", "mc_table", "mc_db",
            "wdata_datasource_secret", "da_datasource_project_rel", "da_datasource",
            "wdata_project_member_role", "wdata_project_role_permission", "wdata_project_role",
            "att_project_user_rel", "att_project")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    private TaskInput input(String name, String scope, ScopeInput... scopes) {
        return new TaskInput(name, Long.toString(datasource), scope,
            scopes.length == 0 ? null : List.of(scopes), "11", "同步说明", null);
    }

    @Test
    void createListGetAndUpdateReplaceScopes() {
        Id created = service.create(owner, project, input("客户库采集", "1",
            new ScopeInput(System.getenv("WDATA_TEST_SOURCE_DATABASE"), "fixture")));
        Task task = service.get(owner, Long.parseLong(created.id()));
        assertEquals("客户库采集", task.name());
        assertEquals("PostgreSQL", task.dbType());
        assertEquals("fixture", task.scopes().get(0).schemaName());
        assertEquals("11", task.leaderUserId());
        service.create(owner, project, input("客户库采集二", "2"));
        assertEquals(2, service.list(owner, new TaskQuery(null, 1, 10, null)).total());
        assertEquals(1, service.list(owner, new TaskQuery("采集二", 1, 10, null)).total());
        assertEquals(400, status(() -> service.create(owner, project, input("", "1"))));
        assertEquals(400, status(() -> service.create(owner, project, input("坏范围", "1"))));
        assertEquals(404, status(() -> service.create(owner, project, new TaskInput("坏数据源", "999999",
            "2", null, null, null, null))));
        assertEquals(404, status(() -> service.create(principal(22), project, input("越权者", "2"))));
        service.update(owner, project, Long.parseLong(created.id()), input("客户库采集改", "2"));
        Task updated = service.get(owner, Long.parseLong(created.id()));
        assertEquals("客户库采集改", updated.name());
        assertEquals("2", updated.collectionScope());
        assertTrue(updated.scopes().isEmpty());
    }

    @Test
    void runDiscoversTheRegisteredSchemaAndWritesTheDatabase() throws Exception {
        Id created = service.create(owner, project, input("发现库任务", "2"));
        long task = Long.parseLong(created.id());
        Id instance = service.run(owner, project, task);
        Instance settled = awaitSettled(task);
        assertEquals("9", settled.status(), settled.failCause());
        assertEquals(1, settled.totalCount());
        Long dbId = jdbc.queryForObject("SELECT id FROM mc_db WHERE tenant_id=:tenant AND datasource_id=:ds",
            new MapSqlParameterSource("tenant", tenant).addValue("ds", datasource), Long.class);
        MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenant).addValue("id", dbId);
        assertEquals(System.getenv("WDATA_TEST_SOURCE_DATABASE"),
            jdbc.queryForObject("SELECT db_name FROM mc_db WHERE id=:id AND tenant_id=:tenant", args, String.class));
        assertEquals("fixture",
            jdbc.queryForObject("SELECT schema_name FROM mc_db WHERE id=:id AND tenant_id=:tenant", args, String.class));
        assertEquals(Long.toString(project), settled.projectId());
        assertEquals(Long.toString(11), settled.triggerBy());
        assertEquals(3, service.logs(owner, Long.parseLong(instance.id())).size());
        // A second run after the first settled is fine; the database row is reused, not duplicated.
        service.run(owner, project, task);
        awaitSettled(task);
        assertEquals(1, count("SELECT count(*) FROM mc_db WHERE tenant_id=:tenant AND datasource_id=:ds",
            new MapSqlParameterSource("tenant", tenant).addValue("ds", datasource)));
    }

    @Test
    void aSecondTriggerWhileRunningIsA409AndStaleRowsSettleAsInterrupted() {
        Id created = service.create(owner, project, input("单飞任务", "2"));
        long task = Long.parseLong(created.id());
        // A running row of this process: the index rejects the second trigger.
        jdbc.update("INSERT INTO mc_task_instance (tenant_id,task_id,collection_scope,trigger_by,project_id) "
            + "VALUES (:tenant,:task,'2',11,:project)", new MapSqlParameterSource("tenant", tenant)
            .addValue("task", task).addValue("project", project));
        assertEquals(409, status(() -> service.run(owner, project, task)));
        // The same row older than this process settles as interrupted on the next look or trigger.
        jdbc.update("UPDATE mc_task_instance SET start_time=:started WHERE tenant_id=:tenant AND task_id=:task",
            new MapSqlParameterSource("tenant", tenant).addValue("task", task)
                .addValue("started", java.sql.Timestamp.from(java.time.Instant.now().minusSeconds(3600))));
        Page<Instance> settled = service.instances(owner, new InstanceQuery(Long.toString(task), 1, 10));
        assertEquals("3", settled.list().get(0).status());
        // After settling, the task can run again.
        service.run(owner, project, task);
        assertEquals(2, service.instances(owner, new InstanceQuery(Long.toString(task), 1, 10)).total());
    }

    @Test
    void instanceAndLogAccessCheckTheirPermissions() {
        Id created = service.create(owner, project, input("权限任务", "2"));
        long task = Long.parseLong(created.id());
        assertEquals(403, status(() -> service.instances(principal(22, false), new InstanceQuery(null, 1, 10))));
        assertEquals(403, status(() -> service.logs(principal(22, false), 1)));
        assertEquals(403, status(() -> service.run(principal(22, false), project, task)));
        assertEquals(404, status(() -> service.logs(owner, 999999)));
        service.run(owner, project, task);
        Page<Instance> instances = service.instances(owner, new InstanceQuery(Long.toString(task), 1, 10));
        assertEquals(1, instances.total());
        assertEquals(task, Long.parseLong(instances.list().get(0).taskId()));
        assertTrue(!service.logs(owner, Long.parseLong(instances.list().get(0).id())).isEmpty());
    }

    private Instance awaitSettled(long task) throws Exception {
        for (int i = 0; i < 100; i++) {
            Instance instance = service.instances(owner, new InstanceQuery(Long.toString(task), 1, 1))
                .list().get(0);
            if (!"1".equals(instance.status())) return instance;
            Thread.sleep(100);
        }
        throw new IllegalStateException("instance did not settle");
    }

    private int count(String sql, MapSqlParameterSource args) {
        Long value = jdbc.queryForObject(sql, args, Long.class);
        return value == null ? 0 : value.intValue();
    }

    private Principal principal(long user) {
        return principal(user, true);
    }

    private Principal principal(long user, boolean withMetadata) {
        Set<String> permissions = withMetadata
            ? Set.of(union())
            : PLATFORM;
        return new Principal(user, tenant, "test-user", false, permissions, "Bearer test", Long.toString(tenant));
    }

    private static String[] union() {
        String[] merged = new String[PLATFORM.size() + METADATA.size()];
        int index = 0;
        for (String value : PLATFORM) merged[index++] = value;
        for (String value : METADATA) merged[index++] = value;
        return merged;
    }

    private static int status(Action action) {
        try {
            action.run();
            return 200;
        } catch (ResponseStatusException ex) {
            return ex.getStatusCode().value();
        } catch (DataIntegrityViolationException ex) {
            return 409;
        }
    }

    private interface Action {
        void run();
    }
}
