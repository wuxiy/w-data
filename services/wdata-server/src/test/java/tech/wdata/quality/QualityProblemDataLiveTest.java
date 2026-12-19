package tech.wdata.quality;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
import tech.wdata.asset.AssetModels;
import tech.wdata.asset.AssetService;
import tech.wdata.datasource.DatasourceModels;
import tech.wdata.datasource.DatasourceSecrets;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DorisDatasourceConnector;
import tech.wdata.datasource.PgDatasourceConnector;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectService;
import tech.wdata.quality.QualityModels.AssetResult;
import tech.wdata.quality.QualityModels.EvaluateInput;
import tech.wdata.quality.QualityModels.Id;
import tech.wdata.quality.QualityModels.LogQuery;
import tech.wdata.quality.QualityModels.ObjectInput;
import tech.wdata.quality.QualityModels.ProblemPage;
import tech.wdata.quality.QualityModels.QualityLogDetail;
import tech.wdata.quality.QualityModels.RemarkInput;
import tech.wdata.quality.QualityModels.SpotCheck;
import tech.wdata.quality.QualityModels.TaskInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;
import tools.jackson.databind.ObjectMapper;

/**
 * Problem data, the spot check and the asset's quality tab against the isolated stack's real
 * PostgreSQL: the runs come from the real executor, the spot check reads the real table through the
 * read-only query entry with the caller. The table is the test's own and is dropped afterwards.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_SOURCE_PASSWORD", matches = ".+")
class QualityProblemDataLiveTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign", "da:asset:list", "da:asset:query", "da:asset:add", "da:asset:edit");
    private static final Set<String> QUALITY = Set.of("da:qualityTask:index", "da:qualityTask:add",
        "da:qualityTask:edit", "da:qualityTask:info", "da:qualityTask:once", "da:qualityLog:index",
        "da:qualityLog:edit", "da:qualityLog:spotCheck");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private final String table = "quality_problems_" + ThreadLocalRandom.current().nextInt(100000, 999999);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private AssetService assets;
    private QualityTaskService tasks;
    private QualityLogService logs;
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
    void setup() throws Exception {
        String url = env("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-quality-problems-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, env("WDATA_TEST_DB_USER"),
            env("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        owner = principal(11, tenant, union());
        ProjectAccess access = new ProjectAccess(jdbc, new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        ProjectService projects = new ProjectService(jdbc, identity, access,
            new tech.wdata.project.ProjectRoleService(jdbc, access, identity),
            new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        host = env("WDATA_TEST_SOURCE_HOST");
        port = Integer.parseInt(env("WDATA_TEST_SOURCE_PORT"));
        database = env("WDATA_TEST_SOURCE_DATABASE");
        PgDatasourceConnector connector = new PgDatasourceConnector(host + ":" + port);
        DatasourceService datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
        ObjectMapper json = new ObjectMapper();
        QualityRunner runner = new QualityRunner(jdbc, transactions, datasources, json);
        assets = new AssetService(jdbc, transactions, datasources);
        tasks = new QualityTaskService(jdbc, transactions, identity, datasources, assets, json);
        logs = new QualityLogService(jdbc, datasources, runner, json);
        project = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new tech.wdata.project.ProjectModels.ProjectInput("问题数据测试", "11", null, "1", null))));
        pgDatasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null, "问题数据源",
            "PostgreSQL", host, port, database, "fixture", env("WDATA_TEST_SOURCE_USER"),
            env("WDATA_TEST_SOURCE_PASSWORD"), "disable", "synthetic", null, "1", List.of(Long.toString(project)))));
        try (Connection connection = source(); Statement statement = connection.createStatement()) {
            statement.execute("CREATE TABLE fixture.\"" + table + "\" (id INT PRIMARY KEY, name VARCHAR(40), "
                + "city VARCHAR(20))");
            statement.execute("INSERT INTO fixture.\"" + table + "\" VALUES (1,'abc','SIN'),(2,'ab','sin'),"
                + "(3,'abcd','PJ'),(4,NULL,NULL),(5,'a1','SIN'),(6,'abcdef','NY')");
        }
    }

    @AfterEach
    void cleanup() throws Exception {
        if (jdbc == null) return;
        for (int i = 0; i < 100; i++) {
            Long running = jdbc.queryForObject("SELECT count(*) FROM dpp_quality_log WHERE tenant_id=:tenant "
                + "AND success_flag='2'", new MapSqlParameterSource("tenant", tenant), Long.class);
            if (running == null || running == 0) break;
            Thread.sleep(100);
        }
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (String name : List.of("dpp_evaluate_error_data", "dpp_evaluate_log", "dpp_quality_log",
            "dpp_quality_task_evaluate", "dpp_quality_task_obj", "dpp_quality_task", "da_asset_column",
            "da_asset_project_rel", "da_asset", "wdata_datasource_secret", "da_datasource_project_rel",
            "da_datasource", "wdata_project_member_role", "wdata_project_role_permission", "wdata_project_role",
            "att_project_user_rel", "att_project")) {
            jdbc.update("DELETE FROM " + name + " WHERE tenant_id IN (:tenants)", tenants);
        }
        try (Connection connection = source(); Statement statement = connection.createStatement()) {
            statement.execute("DROP TABLE IF EXISTS fixture.\"" + table + "\"");
        }
    }

    private Connection source() throws Exception {
        return DriverManager.getConnection("jdbc:postgresql://" + host + ":" + port + "/" + database,
            env("WDATA_TEST_SOURCE_USER"), env("WDATA_TEST_SOURCE_PASSWORD"));
    }

    private static Map<String, Object> rule(Object... pairs) {
        Map<String, Object> rule = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) rule.put((String) pairs[i], pairs[i + 1]);
        return rule;
    }

    private static EvaluateInput evaluate(String code, String type, List<String> columns, Map<String, Object> form,
        String filter) {
        return new EvaluateInput("行", code, code, code, type, columns, form, filter, null);
    }

    private long task(Long assetId, List<EvaluateInput> evaluates) {
        return Long.parseLong(tasks.create(owner, new TaskInput("问题数据任务", "trade", null, null, assetId,
            Long.toString(project), List.of(new ObjectInput("行", Long.toString(pgDatasource), table)),
            evaluates)).id());
    }

    private QualityLogDetail runAndAwait(long taskId) throws Exception {
        Id log = logs.trigger(owner, taskId, project);
        for (int i = 0; i < 200; i++) {
            QualityLogDetail detail = logs.detail(owner, Long.parseLong(log.id()));
            if (!"2".equals(detail.log().successFlag())) return detail;
            Thread.sleep(100);
        }
        throw new IllegalStateException("the execution did not settle");
    }

    @Test
    void problemRowsArePagedInColumnOrderAndTakeARemarkAndAnIgnoreFlag() throws Exception {
        long taskId = task(null, List.of(evaluate("LEN", "LENGTH_VALIDATION", List.of("name"),
            rule("maxLength", 5), null)));
        QualityLogDetail detail = runAndAwait(taskId);
        long logId = Long.parseLong(detail.log().id());
        long evaluateLogId = Long.parseLong(detail.evaluates().get(0).id());

        // The rule fails the rows without a name (4) and with the over-long name (6): two rows, in table order.
        ProblemPage first = logs.problems(owner, logId, evaluateLogId, 1, 1);
        assertEquals(2, first.total());
        assertEquals(1, first.list().size());
        assertEquals(List.of("id", "name", "city"), first.columns());
        assertEquals("4", first.list().get(0).rowData().get("id"));
        assertNull(first.list().get(0).rowData().get("name"));
        assertEquals("0", first.list().get(0).ignoredFlag());
        assertEquals("LEN", first.list().get(0).ruleCode());
        ProblemPage second = logs.problems(owner, logId, evaluateLogId, 2, 1);
        assertEquals("6", second.list().get(0).rowData().get("id"));
        assertTrue(logs.problems(owner, logId, evaluateLogId, 3, 1).list().isEmpty());

        // A remark and an ignore flag on one row; the other row is untouched.
        String target = second.list().get(0).id();
        logs.updateProblem(owner, Long.parseLong(target), new RemarkInput("已核对，保留", "1"));
        ProblemRowView noted = rowOf(logs.problems(owner, logId, evaluateLogId, 1, 10), target);
        assertEquals("已核对，保留", noted.remark());
        assertEquals("1", noted.ignoredFlag());
        assertEquals("0", logs.problems(owner, logId, evaluateLogId, 1, 10).list().get(0).ignoredFlag());
        // A blank remark clears it; a null field leaves the stored value as it was.
        logs.updateProblem(owner, Long.parseLong(target), new RemarkInput("  ", null));
        assertNull(rowOf(logs.problems(owner, logId, evaluateLogId, 1, 10), target).remark());
        assertEquals("1", rowOf(logs.problems(owner, logId, evaluateLogId, 1, 10), target).ignoredFlag());
        assertEquals(400, status(() -> logs.updateProblem(owner, Long.parseLong(target),
            new RemarkInput("备注", "也许"))));
        assertEquals(400, status(() -> logs.updateProblem(owner, Long.parseLong(target), new RemarkInput(null, null))));
        assertEquals(404, status(() -> logs.updateProblem(owner, 999_999_999L, new RemarkInput("备注", "0"))));
        // Reading the rows takes the log's read permission; writing a note takes the edit permission.
        assertEquals(403, status(() -> logs.problems(principal(11, tenant, PLATFORM), logId, evaluateLogId, 1, 10)));
        assertEquals(403, status(() -> logs.updateProblem(principal(11, tenant, Set.of("da:qualityLog:index")),
            Long.parseLong(target), new RemarkInput("备注", "0"))));
        // A result row of another run, or another tenant's run, is out of reach.
        assertEquals(404, status(() -> logs.problems(owner, logId + 1_000_000, evaluateLogId, 1, 10)));
        assertEquals(404, status(() -> logs.problems(principal(11, tenant + 1, union()), logId, evaluateLogId, 1, 10)));
    }

    @Test
    void theSpotCheckReadsTheFailingRowsAndThePassingRowsThroughTheQueryEntry() throws Exception {
        long taskId = task(null, List.of(
            evaluate("ENUM", "ENUM_VALIDATION", List.of("city"), rule("validValues", List.of("SIN")), "id <= 5"),
            evaluate("BROKEN", "CHARACTER_VALIDATION", List.of("name"), rule("useRegexFlag", true, "regex", "^["), null)));
        QualityLogDetail detail = runAndAwait(taskId);
        long logId = Long.parseLong(detail.log().id());
        long enumResult = Long.parseLong(detail.evaluates().stream()
            .filter(row -> "ENUM".equals(row.ruleCode())).findFirst().orElseThrow().id());
        long brokenResult = Long.parseLong(detail.evaluates().stream()
            .filter(row -> "BROKEN".equals(row.ruleCode())).findFirst().orElseThrow().id());

        SpotCheck failing = logs.spotCheck(owner, logId, enumResult, project, false);
        assertEquals(List.of("id", "name", "city"), failing.columns().stream()
            .map(tech.wdata.datasource.Selection.SelectionColumn::name).toList());
        assertEquals(List.of("2", "3"), failing.rows().stream().map(row -> row.get(0)).toList());
        SpotCheck passing = logs.spotCheck(owner, logId, enumResult, project, true);
        // The filter still applies, and the null city (row 4) is neither failing nor passing.
        assertEquals(List.of("1", "5"), passing.rows().stream().map(row -> row.get(0)).toList());
        assertTrue(!passing.truncated());

        // A rule that did not complete its check has nothing to spot-check.
        assertEquals(400, status(() -> logs.spotCheck(owner, logId, brokenResult, project, false)));
        // The spot check reads the target with the caller: its permission, the project and the datasource apply.
        assertEquals(403, status(() -> logs.spotCheck(principal(11, tenant, QUALITY_READ_ONLY), logId, enumResult,
            project, false)));
        assertEquals(404, status(() -> logs.spotCheck(principal(22, tenant, union()), logId, enumResult, project, false)));
        assertEquals(404, status(() -> logs.spotCheck(owner, logId, enumResult, project + 1_000_000, false)));
        assertEquals(404, status(() -> logs.spotCheck(owner, logId, enumResult + 1_000_000, project, false)));
    }

    @Test
    void theAssetQualityTabListsTheTasksCreatedForTheAssetWithTheirLatestRun() throws Exception {
        long asset = Long.parseLong(assets.register(owner, new AssetModels.RegisterInput(Long.toString(project),
            Long.toString(pgDatasource), null, "1", null, null, null, null, null,
            List.of(new AssetModels.RegisterItem("customer_%", null, null)))).get(0).id());
        long assetTask = task(asset, List.of(evaluate("LEN", "LENGTH_VALIDATION", List.of("name"),
            rule("maxLength", 5), null)));
        task(null, List.of());

        // Before any execution the task is listed without a run.
        List<AssetResult> before = logs.assetResults(owner, asset);
        assertEquals(1, before.size());
        assertEquals(Long.toString(assetTask), before.get(0).task().id());
        assertNull(before.get(0).latestLog());

        QualityLogDetail detail = runAndAwait(assetTask);
        List<AssetResult> after = logs.assetResults(owner, asset);
        assertEquals(1, after.size());
        assertEquals("0", after.get(0).latestLog().successFlag());
        assertEquals(2, after.get(0).latestLog().problemData());
        assertEquals(detail.evaluates().size(), after.get(0).evaluates().size());
        // A task that is not the asset's does not show up, and neither does another asset's.
        assertEquals(0, logs.assetResults(owner, asset + 1_000_000).size());
        assertEquals(403, status(() -> logs.assetResults(principal(11, tenant, PLATFORM), asset)));
        assertEquals(1, logs.list(owner, new LogQuery(null, 1, 10)).total());
    }

    private record ProblemRowView(String remark, String ignoredFlag) {}

    private static ProblemRowView rowOf(ProblemPage page, String id) {
        return page.list().stream().filter(row -> id.equals(row.id()))
            .map(row -> new ProblemRowView(row.remark(), row.ignoredFlag())).findFirst().orElseThrow();
    }

    /** Every quality permission but the spot check. */
    private static final Set<String> QUALITY_READ_ONLY = Set.of("da:qualityTask:index", "da:qualityTask:add",
        "da:qualityTask:edit", "da:qualityTask:info", "da:qualityTask:once", "da:qualityLog:index", "da:qualityLog:edit");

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
