package tech.wdata.quality;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.asset.AssetModels;
import tech.wdata.asset.AssetService;
import tech.wdata.datasource.DatasourceModels;
import tech.wdata.datasource.DatasourceSecrets;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DorisDatasourceConnector;
import tech.wdata.datasource.PgDatasourceConnector;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectService;
import tech.wdata.quality.QualityModels.EvaluateInput;
import tech.wdata.quality.QualityModels.EvaluateRow;
import tech.wdata.quality.QualityModels.Id;
import tech.wdata.quality.QualityModels.ObjectInput;
import tech.wdata.quality.QualityModels.TaskDetail;
import tech.wdata.quality.QualityModels.TaskInput;
import tech.wdata.quality.QualityModels.TaskQuery;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;
import tools.jackson.databind.ObjectMapper;

/**
 * Quality tasks on the isolated PostgreSQL with the migrations, discovering through the real
 * datasource domain against the runner's real PostgreSQL source: objects and evaluates saved as a
 * whole and replaced on update, every refusal decided before the write, and the permissions.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_SOURCE_PASSWORD", matches = ".+")
class QualityTaskPostgresTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign", "da:asset:list", "da:asset:query", "da:asset:add", "da:asset:edit");
    private static final Set<String> QUALITY = Set.of("da:qualityTask:index", "da:qualityTask:add",
        "da:qualityTask:edit", "da:qualityTask:info");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private IdentityClient identity;
    private DatasourceService datasources;
    private AssetService assets;
    private QualityTaskService service;
    private Principal owner;
    private long project;
    private long fixtureDatasource;
    private long publicDatasource;

    private static String env(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated environment: " + name);
        return value;
    }

    @BeforeEach
    void setup() {
        String url = env("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-quality-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, env("WDATA_TEST_DB_USER"),
            env("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        when(identity.getUser(any(), eq(999L))).thenThrow(
            new ResponseStatusException(HttpStatus.NOT_FOUND, "人员不存在"));
        owner = principal(11, tenant, union());
        ProjectAccess access = new ProjectAccess(jdbc, new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        ProjectService projects = new ProjectService(jdbc, identity, access,
            new tech.wdata.project.ProjectRoleService(jdbc, access, identity),
            new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        String host = env("WDATA_TEST_SOURCE_HOST");
        int port = Integer.parseInt(env("WDATA_TEST_SOURCE_PORT"));
        PgDatasourceConnector connector = new PgDatasourceConnector(host + ":" + port);
        datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
        assets = new AssetService(jdbc, transactions, datasources);
        service = new QualityTaskService(jdbc, transactions, identity, datasources, assets, new ObjectMapper());
        project = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new tech.wdata.project.ProjectModels.ProjectInput("质量测试", "11", null, "1", null))));
        fixtureDatasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null, "质量源一",
            "PostgreSQL", host, port, env("WDATA_TEST_SOURCE_DATABASE"), "fixture", env("WDATA_TEST_SOURCE_USER"),
            env("WDATA_TEST_SOURCE_PASSWORD"), "disable", "synthetic", null, "1", List.of(Long.toString(project)))));
        publicDatasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null, "质量源二",
            "PostgreSQL", host, port, env("WDATA_TEST_SOURCE_DATABASE"), "public", env("WDATA_TEST_SOURCE_USER"),
            env("WDATA_TEST_SOURCE_PASSWORD"), "disable", "synthetic", null, "1", List.of(Long.toString(project)))));
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (String table : List.of("dpp_quality_task_evaluate", "dpp_quality_task_obj", "dpp_quality_task",
            "da_asset_column", "da_asset_project_rel", "da_asset", "wdata_datasource_secret",
            "da_datasource_project_rel", "da_datasource", "wdata_project_member_role", "wdata_project_role_permission",
            "wdata_project_role", "att_project_user_rel", "att_project")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    private static ObjectInput object(String name, long datasourceId, String table) {
        return new ObjectInput(name, Long.toString(datasourceId), table);
    }

    private static EvaluateInput evaluate(String objectName, String column, String whereClause) {
        return new EvaluateInput(objectName, "校验-" + column, "RULE_" + column, column + " 规则", "LENGTH_VALIDATION",
            List.of(column), Map.of("maxLength", 10), whereClause, "长度不超过 10");
    }

    private TaskInput input(List<ObjectInput> objects, List<EvaluateInput> evaluates) {
        return new TaskInput("订单质量任务", "trade", "11", "每日核对", null, Long.toString(project), objects, evaluates);
    }

    private int count(String table) {
        Integer value = jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE tenant_id=:tenant",
            new MapSqlParameterSource("tenant", tenant), Integer.class);
        return value == null ? 0 : value;
    }

    @Test
    void savesObjectsAndEvaluatesAsAWholeAndReplacesThemOnUpdate() {
        Id created = service.create(owner, input(
            List.of(object("客户", fixtureDatasource, "customer_%"), object("订单", publicDatasource, "wd_e2e_orders")),
            List.of(evaluate("客户", "id", "id > 1"), evaluate("订单", "order_name", null))));
        long id = Long.parseLong(created.id());
        TaskDetail detail = service.detail(owner, id);
        assertEquals("订单质量任务", detail.task().taskName());
        assertEquals("0", detail.task().assetFlag());
        assertEquals(2, detail.objects().size());
        assertEquals("wd_e2e_orders", detail.objects().get(1).tableName());
        assertEquals(2, detail.evaluates().size());
        EvaluateRow first = detail.evaluates().get(0);
        assertEquals("客户", first.objectName());
        assertEquals("id", first.columns().get(0));
        assertEquals("id > 1", first.whereClause());
        assertEquals(10, first.rule().get("maxLength"));
        assertEquals("RULE_id", first.ruleCode());
        // The list shows the task; the detail carries its children.
        assertEquals(1, service.list(owner, new TaskQuery("订单", 1, 10)).total());
        assertEquals(0, service.list(owner, new TaskQuery("不存在", 1, 10)).total());

        // Update: one object renamed, one evaluate dropped, the filter cleared; nothing is left over.
        service.update(owner, id, input(List.of(object("客户表", fixtureDatasource, "customer_%")),
            List.of(evaluate("客户表", "note", null))));
        TaskDetail updated = service.detail(owner, id);
        assertEquals(1, updated.objects().size());
        assertEquals("客户表", updated.objects().get(0).name());
        assertEquals(1, updated.evaluates().size());
        assertEquals("客户表", updated.evaluates().get(0).objectName());
        assertNull(updated.evaluates().get(0).whereClause());
        assertEquals(1, count("dpp_quality_task_obj"));
        assertEquals(1, count("dpp_quality_task_evaluate"));
        assertEquals(1, count("dpp_quality_task"));
    }

    @Test
    void anAssetTaskCarriesTheAssetItWasCreatedFor() {
        long asset = Long.parseLong(assets.register(owner, new AssetModels.RegisterInput(Long.toString(project),
            Long.toString(fixtureDatasource), null, "1", null, null, null, null, null,
            List.of(new AssetModels.RegisterItem("customer_%", null, null)))).get(0).id());
        long id = Long.parseLong(service.create(owner, new TaskInput("资产质量", "trade", null, null, asset,
            Long.toString(project), List.of(object("客户", fixtureDatasource, "customer_%")), List.of())).id());
        assertEquals("1", service.detail(owner, id).task().assetFlag());
        assertEquals(Long.toString(asset), service.detail(owner, id).task().assetId());
    }

    @Test
    void everyRefusalComesBeforeTheWrite() {
        int before = count("dpp_quality_task");
        // A datasource outside the project, a table discovery does not return, a column it does not return.
        assertEquals(404, status(() -> service.create(owner, input(
            List.of(object("越界", fixtureDatasource + 1_000_000, "customer_%")), List.of()))));
        assertEquals(400, status(() -> service.create(owner, input(
            List.of(object("缺表", fixtureDatasource, "no_such_table")), List.of()))));
        assertEquals(400, status(() -> service.create(owner, input(
            List.of(object("客户", fixtureDatasource, "customer_%")),
            List.of(new EvaluateInput("客户", "名字", "CODE", "规则", "LENGTH_VALIDATION", List.of("no_such_column"),
                Map.of("maxLength", 10), null, null))))));
        // A filter fragment that breaks the fragment rules, an unsupported type, a missing category,
        // no object at all, a duplicate object name, an unknown asset, an unknown person.
        assertEquals(400, status(() -> service.create(owner, input(
            List.of(object("客户", fixtureDatasource, "customer_%")), List.of(evaluate("客户", "id", "a; DROP t"))))));
        assertEquals(400, status(() -> service.create(owner, input(
            List.of(object("客户", fixtureDatasource, "customer_%")),
            List.of(new EvaluateInput("客户", "名字", "CODE", "规则", "COMPOSITE_UNIQUENESS_VALIDATION", List.of("id"),
                Map.of(), null, null))))));
        assertEquals(400, status(() -> service.create(owner, new TaskInput("缺类目", " ", null, null, null,
            Long.toString(project), List.of(object("客户", fixtureDatasource, "customer_%")), List.of()))));
        assertEquals(400, status(() -> service.create(owner, input(List.of(), List.of()))));
        assertEquals(400, status(() -> service.create(owner, input(
            List.of(object("重名", fixtureDatasource, "customer_%"), object("重名", fixtureDatasource, "customer_%")),
            List.of()))));
        assertEquals(400, status(() -> service.create(owner, new TaskInput("资产不存在", "trade", null, null, 999L,
            Long.toString(project), List.of(object("客户", fixtureDatasource, "customer_%")), List.of()))));
        assertEquals(404, status(() -> service.create(owner, new TaskInput("负责人不存在", "trade", "999", null, null,
            Long.toString(project), List.of(object("客户", fixtureDatasource, "customer_%")), List.of()))));
        // A form that does not fit its type: a length rule with neither bound.
        assertEquals(400, status(() -> service.create(owner, input(
            List.of(object("客户", fixtureDatasource, "customer_%")),
            List.of(new EvaluateInput("客户", "名字", "CODE", "规则", "LENGTH_VALIDATION", List.of("id"),
                Map.of(), null, null))))));
        // An evaluate that names no object of the task.
        assertEquals(400, status(() -> service.create(owner, input(
            List.of(object("客户", fixtureDatasource, "customer_%")), List.of(evaluate("陌生人", "id", null))))));
        assertEquals(before, count("dpp_quality_task"));
        assertEquals(0, count("dpp_quality_task_obj"));
        // An update with a refused body leaves the stored task as it was.
        long id = Long.parseLong(service.create(owner, input(
            List.of(object("客户", fixtureDatasource, "customer_%")), List.of(evaluate("客户", "id", null)))).id());
        assertEquals(400, status(() -> service.update(owner, id, input(
            List.of(object("缺表", fixtureDatasource, "no_such_table")), List.of()))));
        assertEquals("RULE_id", service.detail(owner, id).evaluates().get(0).ruleCode());
        // Missing or unknown tasks are 404 for update and detail.
        assertEquals(404, status(() -> service.update(owner, id + 1_000_000, input(
            List.of(object("客户", fixtureDatasource, "customer_%")), List.of()))));
        assertEquals(404, status(() -> service.detail(owner, id + 1_000_000)));
    }

    @Test
    void permissionsAndTenantScopeGuardEveryEntry() {
        long id = Long.parseLong(service.create(owner, input(
            List.of(object("客户", fixtureDatasource, "customer_%")), List.of())).id());
        assertEquals(403, status(() -> service.list(principal(11, tenant, PLATFORM), new TaskQuery(null, 1, 10))));
        assertEquals(403, status(() -> service.detail(principal(11, tenant, Set.of("da:qualityTask:index")), id)));
        assertEquals(403, status(() -> service.create(principal(11, tenant, Set.of("da:qualityTask:index")),
            input(List.of(object("客户", fixtureDatasource, "customer_%")), List.of()))));
        assertEquals(403, status(() -> service.update(principal(11, tenant, Set.of("da:qualityTask:index")), id,
            input(List.of(object("客户", fixtureDatasource, "customer_%")), List.of()))));
        // Another tenant cannot see or change the task.
        Principal other = principal(11, tenant + 1, union());
        assertEquals(404, status(() -> service.detail(other, id)));
        assertEquals(404, status(() -> service.update(other, id,
            input(List.of(object("客户", fixtureDatasource, "customer_%")), List.of()))));
        // Discovery feeds: the project's discoverable datasources and one table's columns.
        assertEquals(2, service.discoverables(owner, project).size());
        assertTrue(service.columns(owner, project, fixtureDatasource, "customer_%").containsAll(List.of("id", "note")));
        assertEquals(404, status(() -> service.columns(owner, project + 1_000_000, fixtureDatasource, "customer_%")));
        // Discovery of a table the source does not have yields no columns rather than an error.
        assertTrue(service.columns(owner, project, fixtureDatasource, "no_such_table").isEmpty());
    }

    private static Principal principal(long user, long owner, Set<String> permissions) {
        return new Principal(user, owner, "test-user", false, permissions, "Bearer test", Long.toString(owner));
    }

    private static Set<String> union() {
        java.util.Set<String> merged = new java.util.HashSet<>(PLATFORM);
        merged.addAll(QUALITY);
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
