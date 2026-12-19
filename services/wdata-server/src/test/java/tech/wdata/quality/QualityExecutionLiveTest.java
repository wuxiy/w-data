package tech.wdata.quality;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.ArrayList;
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
import tech.wdata.datasource.DatasourceModels;
import tech.wdata.datasource.DatasourceSecrets;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DorisDatasourceConnector;
import tech.wdata.datasource.PgDatasourceConnector;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectService;
import tech.wdata.quality.QualityModels.EvaluateInput;
import tech.wdata.quality.QualityModels.EvaluateLog;
import tech.wdata.quality.QualityModels.Id;
import tech.wdata.quality.QualityModels.LogQuery;
import tech.wdata.quality.QualityModels.ObjectInput;
import tech.wdata.quality.QualityModels.QualityLog;
import tech.wdata.quality.QualityModels.QualityLogDetail;
import tech.wdata.quality.QualityModels.TaskInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;
import tools.jackson.databind.ObjectMapper;

/**
 * Executing quality tasks against the isolated stack's real PostgreSQL and real Doris: every rule
 * type checked on rows crafted for it (nulls under both settings, a filter, more failing rows than
 * a run keeps), a rule the database refuses, the single execution per task, and the permissions.
 * The PostgreSQL table is the test's own and is dropped afterwards; the Doris table is the runner's
 * read-only fixture. Every credential comes from the runner.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_SOURCE_PASSWORD", matches = ".+")
class QualityExecutionLiveTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign");
    private static final Set<String> QUALITY = Set.of("da:qualityTask:index", "da:qualityTask:add",
        "da:qualityTask:edit", "da:qualityTask:info", "da:qualityTask:once", "da:qualityLog:index");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private final String suffix = "_" + ThreadLocalRandom.current().nextInt(100000, 999999);
    private final List<String> createdTables = new ArrayList<>();
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private DatasourceService datasources;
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
    void setup() {
        String url = env("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-quality-execution-test";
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
        String allowed = host + ":" + port;
        if (System.getenv("WDATA_E2E_DORIS_HOST") != null) {
            allowed += "," + env("WDATA_E2E_DORIS_HOST") + ":" + env("WDATA_E2E_DORIS_PORT");
        }
        PgDatasourceConnector connector = new PgDatasourceConnector(allowed);
        datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
        ObjectMapper json = new ObjectMapper();
        QualityRunner runner = new QualityRunner(jdbc, transactions, datasources, json);
        tasks = new QualityTaskService(jdbc, transactions, identity, datasources,
            new tech.wdata.asset.AssetService(jdbc, transactions, datasources), json);
        logs = new QualityLogService(jdbc, datasources, runner, json);
        project = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new tech.wdata.project.ProjectModels.ProjectInput("质量执行测试", "11", null, "1", null))));
        pgDatasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null, "质量执行源",
            "PostgreSQL", host, port, database, "fixture", env("WDATA_TEST_SOURCE_USER"),
            env("WDATA_TEST_SOURCE_PASSWORD"), "disable", "synthetic", null, "1", List.of(Long.toString(project)))));
    }

    @AfterEach
    void cleanup() throws Exception {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (int i = 0; i < 100; i++) {
            Long running = jdbc.queryForObject("SELECT count(*) FROM dpp_quality_log WHERE tenant_id IN (:tenants) "
                + "AND success_flag='2'", tenants, Long.class);
            if (running == null || running == 0) break;
            Thread.sleep(100);
        }
        for (String table : List.of("dpp_evaluate_error_data", "dpp_evaluate_log", "dpp_quality_log",
            "dpp_quality_task_evaluate", "dpp_quality_task_obj", "dpp_quality_task", "wdata_datasource_secret",
            "da_datasource_project_rel", "da_datasource", "wdata_project_member_role", "wdata_project_role_permission",
            "wdata_project_role", "att_project_user_rel", "att_project")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
        if (!createdTables.isEmpty()) {
            try (Connection connection = source(); Statement statement = connection.createStatement()) {
                for (String table : createdTables) statement.execute("DROP TABLE IF EXISTS fixture.\"" + table + "\"");
            }
        }
    }

    private Connection source() throws Exception {
        return DriverManager.getConnection("jdbc:postgresql://" + host + ":" + port + "/" + database,
            env("WDATA_TEST_SOURCE_USER"), env("WDATA_TEST_SOURCE_PASSWORD"));
    }

    /** The PostgreSQL table every rule reads: eleven rows, with nulls, over-long, out-of-range and misordered values. */
    private String rulesTable() throws Exception {
        String table = "quality_rules" + suffix;
        try (Connection connection = source(); Statement statement = connection.createStatement()) {
            statement.execute("CREATE TABLE fixture.\"" + table + "\" (id INT PRIMARY KEY, name VARCHAR(40), "
                + "amount NUMERIC(10,2), city VARCHAR(20), start_at DATE, end_at DATE)");
            statement.execute("INSERT INTO fixture.\"" + table + "\" VALUES "
                + "(1,'abc',1.50,'SIN',DATE '2024-01-01',DATE '2024-01-02'),"
                + "(2,'ab',2.00,'sin',DATE '2024-01-01',DATE '2024-01-01'),"
                + "(3,'abcd',3.00,'PJ',DATE '2024-01-02',DATE '2024-01-01'),"
                + "(4,NULL,NULL,NULL,NULL,NULL),"
                + "(5,'a1',5.00,'SIN',DATE '2024-01-01',DATE '2024-01-03'),"
                + "(6,'abcdef',6.00,'NY',DATE '2024-01-01',DATE '2024-01-01'),"
                + "(7,'ab',7.25,'SIN',DATE '2024-01-05',DATE '2024-01-04'),"
                + "(8,'ab',8.00,'SIN',DATE '2024-01-01',DATE '2024-01-02'),"
                + "(9,'a-b',9.00,'SIN',DATE '2024-01-01',DATE '2024-01-02'),"
                + "(10,'ab',10.00,'SIN',DATE '2024-01-01',DATE '2024-01-02'),"
                + "(11,NULL,11.00,'SIN',DATE '2024-01-01',DATE '2024-01-02')");
        }
        createdTables.add(table);
        return table;
    }

    private static Map<String, Object> rule(Object... pairs) {
        Map<String, Object> rule = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) rule.put((String) pairs[i], pairs[i + 1]);
        return rule;
    }

    private static EvaluateInput evaluate(String code, String type, List<String> columns, Map<String, Object> rule,
        String filter) {
        return new EvaluateInput("行", code + " 规则", code, code, type, columns, rule, filter, null);
    }

    private long task(long datasourceId, String table, List<EvaluateInput> evaluates) {
        return Long.parseLong(tasks.create(owner, new TaskInput("执行任务", "trade", null, null, null,
            Long.toString(project), List.of(new ObjectInput("行", Long.toString(datasourceId), table)),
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

    private EvaluateLog result(QualityLogDetail detail, String code) {
        return detail.evaluates().stream().filter(row -> code.equals(row.ruleCode())).findFirst()
            .orElseThrow(() -> new AssertionError("no result for " + code + ": " + detail.evaluates()));
    }

    private long count(String sql) {
        Long value = jdbc.queryForObject(sql, new MapSqlParameterSource("tenant", tenant), Long.class);
        return value == null ? 0 : value;
    }

    @Test
    void everyRuleTypeIsCheckedOnRealPostgreSQLWithTheDocumentedNullSemantics() throws Exception {
        long taskId = task(pgDatasource, rulesTable(), List.of(
            evaluate("LEN_STRICT", "LENGTH_VALIDATION", List.of("name"), rule("maxLength", 5), null),
            evaluate("LEN_IGNORE", "LENGTH_VALIDATION", List.of("name"), rule("maxLength", 5, "ignoreNullValue", true), null),
            evaluate("DECIMAL", "DECIMAL_PRECISION_VALIDATION", List.of("id"), rule("scale", 2, "ignoreNullValue", true), null),
            evaluate("DECIMAL_INT", "DECIMAL_PRECISION_VALIDATION", List.of("id"),
                rule("scale", 2, "skipInteger", true, "ignoreNullValue", true), null),
            evaluate("CHAR", "CHARACTER_VALIDATION", List.of("name"), rule("allowedChars", List.of("1", "2")), null),
            evaluate("CHAR_REGEX", "CHARACTER_VALIDATION", List.of("name"),
                rule("useRegexFlag", true, "regex", "^[a-z]{2,4}$", "ignoreNullValue", true), null),
            evaluate("RANGE", "NUMERIC_RANGE_VALIDATION", List.of("amount"),
                rule("minValue", 1, "maxValue", 9, "includeBoundary", true), null),
            evaluate("RANGE_EXCL", "NUMERIC_RANGE_VALIDATION", List.of("amount"),
                rule("minValue", 1, "maxValue", 9), null),
            evaluate("ENUM", "ENUM_VALIDATION", List.of("city"), rule("validValues", List.of("SIN", "PJ")), null),
            evaluate("ENUM_CASE", "ENUM_VALIDATION", List.of("city"),
                rule("validValues", List.of("sin", "pj"), "ignoreCase", true), null),
            evaluate("GROUP_ALL", "GROUP_FIELD_COMPLETENESS", List.of("name", "city"), rule("fillStrategy", 1), null),
            evaluate("GROUP_ALL_OR_NONE", "GROUP_FIELD_COMPLETENESS", List.of("name", "city"), rule("fillStrategy", 2), null),
            evaluate("TIME_STRICT", "TIME_ORDER_VALIDATION", List.of("start_at", "end_at"),
                rule("conditions", List.of(Map.of("leftField", "start_at", "operator", "<", "rightField", "end_at"))), null),
            evaluate("TIME_IGNORE", "TIME_ORDER_VALIDATION", List.of("start_at", "end_at"),
                rule("ignoreNullValue", true, "conditions",
                    List.of(Map.of("leftField", "start_at", "operator", "<", "rightField", "end_at"))), null),
            evaluate("FILTERED", "ENUM_VALIDATION", List.of("city"), rule("validValues", List.of("SIN", "PJ")), "id <= 5")));

        QualityLogDetail detail = runAndAwait(taskId);
        assertEquals("0", detail.log().successFlag(), detail.log().failCause());
        assertEquals("执行任务", detail.log().taskName());
        assertEquals(Long.toString(project), detail.log().projectId());
        // Failing rows per rule: nulls count only where the form does not ignore them.
        Map<String, Long> expected = new LinkedHashMap<>();
        expected.put("LEN_STRICT", 3L);        // the two rows without a name and 'abcdef'
        expected.put("LEN_IGNORE", 1L);        // 'abcdef' only
        expected.put("DECIMAL", 11L);          // an integer has no decimal point
        expected.put("DECIMAL_INT", 0L);
        expected.put("CHAR", 3L);              // the two rows without a name and 'a-b'
        // Rows: 1 abc, 2 ab/equal dates/sin, 3 abcd/reversed/PJ, 4 all null, 5 a1, 6 abcdef/equal dates/NY,
        // 7 ab/reversed, 8 ab, 9 a-b, 10 ab/10.00, 11 null name/11.00.
        expected.put("CHAR_REGEX", 3L);        // 'a1', 'abcdef' and 'a-b' are not two to four letters
        expected.put("RANGE", 2L);             // 10.00 and 11.00 are out; the null is never an error
        expected.put("RANGE_EXCL", 3L);        // plus 9.00 on the excluded boundary
        expected.put("ENUM", 2L);              // 'sin' and 'NY'
        expected.put("ENUM_CASE", 1L);         // 'NY'
        expected.put("GROUP_ALL", 2L);         // rows 4 and 11 have a null among the two columns
        expected.put("GROUP_ALL_OR_NONE", 1L); // only the half-filled row 11; the all-null row passes
        expected.put("TIME_STRICT", 5L);       // rows 2, 3, 6, 7 and the null row
        expected.put("TIME_IGNORE", 4L);
        expected.put("FILTERED", 1L);
        long sum = 0;
        for (Map.Entry<String, Long> entry : expected.entrySet()) {
            EvaluateLog row = result(detail, entry.getKey());
            assertEquals("0", row.successFlag(), entry.getKey() + ": " + row.failCause());
            // The filtered rule only counts the rows its filter keeps (id <= 5).
            assertEquals(entry.getKey().equals("FILTERED") ? 5 : 11, row.totalCount(), entry.getKey());
            assertEquals(entry.getValue().longValue(), row.problemTotal(), entry.getKey());
            sum += entry.getValue();
        }
        // The run's problem count is the sum over every checked rule, the filtered one included.
        assertEquals(42, sum);
        assertEquals(42, detail.log().problemData());
        // The range rules: a null compared is neither an error nor a pass, so it is never counted.
        assertEquals(0, result(detail, "DECIMAL_INT").problemTotal());
        // Every failing row is stored as a JSON object under its rule's result, null values included.
        assertEquals(42, count("SELECT count(*) FROM dpp_evaluate_error_data"));
        assertEquals(3, count("SELECT count(*) FROM dpp_evaluate_error_data e JOIN dpp_evaluate_log l "
            + "ON l.id=e.evaluate_log_id WHERE l.rule_code='LEN_STRICT'"));
        assertEquals(0, count("SELECT count(*) FROM dpp_evaluate_error_data e JOIN dpp_evaluate_log l "
            + "ON l.id=e.evaluate_log_id WHERE l.rule_code='DECIMAL_INT'"));
        assertEquals(List.of("4", "11"), jdbc.queryForList("SELECT e.row_data->>'id' FROM dpp_evaluate_error_data e "
            + "JOIN dpp_evaluate_log l ON l.id=e.evaluate_log_id WHERE l.rule_code='LEN_STRICT' "
            + "AND e.row_data->>'name' IS NULL ORDER BY e.id", new MapSqlParameterSource("tenant", tenant),
            String.class));
        assertEquals("[\"id\", \"name\", \"amount\", \"city\", \"start_at\", \"end_at\"]",
            jdbc.queryForObject("SELECT l.row_columns::text FROM dpp_evaluate_log l WHERE l.rule_code='LEN_STRICT' "
            + "AND l.tenant_id=:tenant", new MapSqlParameterSource("tenant", tenant), String.class));
    }

    /** A rule whose statement the database refuses is recorded as failed while the others are checked. */
    @Test
    void aRuleTheDatabaseRefusesIsRecordedFailedAndFailsTheRun() throws Exception {
        long taskId = task(pgDatasource, rulesTable(), List.of(
            evaluate("RANGE", "NUMERIC_RANGE_VALIDATION", List.of("amount"), rule("minValue", 1), null),
            evaluate("BROKEN", "CHARACTER_VALIDATION", List.of("name"), rule("useRegexFlag", true, "regex", "^["), null),
            evaluate("ENUM", "ENUM_VALIDATION", List.of("city"), rule("validValues", List.of("SIN")), null)));
        QualityLogDetail detail = runAndAwait(taskId);
        assertEquals("1", detail.log().successFlag());
        assertEquals("1 条规则核对失败", detail.log().failCause());
        assertEquals("1", result(detail, "BROKEN").successFlag());
        assertTrue(result(detail, "BROKEN").failCause().startsWith("核对未能完成"), result(detail, "BROKEN").failCause());
        // The driver's text never reaches the run: only the datasource domain's fixed wording does.
        assertTrue(!result(detail, "BROKEN").failCause().contains("regular expression"), result(detail, "BROKEN").failCause());
        assertEquals("0", result(detail, "RANGE").successFlag());
        assertEquals(0, result(detail, "RANGE").problemTotal());
        assertEquals("0", result(detail, "ENUM").successFlag());
        assertEquals(0, result(detail, "BROKEN").totalCount());
        // The run's problem count sums the checked rules only.
        assertEquals(result(detail, "ENUM").problemTotal(), detail.log().problemData());
        assertEquals(0, count("SELECT count(*) FROM dpp_evaluate_error_data e JOIN dpp_evaluate_log l "
            + "ON l.id=e.evaluate_log_id WHERE l.rule_code='BROKEN'"));
    }

    @Test
    void moreFailingRowsThanARunKeepsAreCountedButOnlyTheFirstThousandAreStored() throws Exception {
        String table = "quality_big" + suffix;
        try (Connection connection = source(); Statement statement = connection.createStatement()) {
            statement.execute("CREATE TABLE fixture.\"" + table + "\" (id INT PRIMARY KEY, name VARCHAR(40))");
            statement.execute("INSERT INTO fixture.\"" + table + "\" SELECT g, 'n' || lpad(g::text, 12, '0') "
                + "FROM generate_series(1, 1500) g");
        }
        createdTables.add(table);
        long taskId = task(pgDatasource, table, List.of(
            evaluate("LONG", "LENGTH_VALIDATION", List.of("name"), rule("maxLength", 5), null)));
        QualityLogDetail detail = runAndAwait(taskId);
        assertEquals("0", detail.log().successFlag());
        assertEquals(1500, result(detail, "LONG").problemTotal());
        assertEquals(1500, detail.log().problemData());
        // The count comes from the check statement; only the first thousand failing rows are kept.
        assertEquals(1000, count("SELECT count(*) FROM dpp_evaluate_error_data"));
    }

    @Test
    void oneExecutionAtATimeAndARunLeftByAnEarlierProcessIsInterrupted() throws Exception {
        long taskId = task(pgDatasource, rulesTable(), List.of(
            evaluate("RANGE", "NUMERIC_RANGE_VALIDATION", List.of("amount"), rule("minValue", 1), null)));
        // A running row of this process holds the task's single slot.
        jdbc.update("INSERT INTO dpp_quality_log (tenant_id, quality_id, name, success_flag, trigger_by, "
            + "project_id) VALUES (:tenant, :task, '执行任务', '2', 11, :project)",
            new MapSqlParameterSource("tenant", tenant).addValue("task", taskId).addValue("project", project));
        assertEquals(409, status(() -> logs.trigger(owner, taskId, project)));
        // Once older than this process it is not this process's work: the next look settles it, and the
        // task can run again.
        jdbc.update("UPDATE dpp_quality_log SET start_time=:started WHERE tenant_id=:tenant AND quality_id=:task",
            new MapSqlParameterSource("tenant", tenant).addValue("task", taskId)
                .addValue("started", java.sql.Timestamp.from(java.time.Instant.now().minusSeconds(3600))));
        List<QualityLog> settled = logs.list(owner, new LogQuery(Long.toString(taskId), 1, 10)).list();
        assertEquals("3", settled.get(0).successFlag());
        QualityLogDetail detail = runAndAwait(taskId);
        assertEquals("0", detail.log().successFlag());
        assertEquals(2, logs.list(owner, new LogQuery(Long.toString(taskId), 1, 10)).total());
        assertEquals(0, logs.list(owner, new LogQuery(null, 1, 10)).total() - 2);
    }

    @Test
    void theTriggerAndTheLogsCheckTheirPermissionsAndTheProject() throws Exception {
        long taskId = task(pgDatasource, rulesTable(), List.of());
        assertEquals(403, status(() -> logs.trigger(principal(11, tenant, PLATFORM), taskId, project)));
        // A caller outside the project, or pointing the run at another project: the discovery verdict, 404.
        assertEquals(404, status(() -> logs.trigger(
            principal(22, tenant, union()), taskId, project)));
        assertEquals(404, status(() -> logs.trigger(owner, taskId, project + 1_000_000)));
        assertEquals(404, status(() -> logs.trigger(owner, taskId + 1_000_000, project)));
        QualityLogDetail detail = runAndAwait(taskId);
        assertEquals("0", detail.log().successFlag());
        assertTrue(detail.evaluates().isEmpty());
        assertEquals("11", detail.log().triggerBy());
        assertEquals(403, status(() -> logs.list(principal(11, tenant, PLATFORM), new LogQuery(null, 1, 10))));
        assertEquals(403, status(() -> logs.detail(principal(11, tenant, Set.of("da:qualityTask:index")),
            Long.parseLong(detail.log().id()))));
        assertEquals(404, status(() -> logs.detail(
            principal(11, tenant + 1, union()), Long.parseLong(detail.log().id()))));
    }

    /** The Doris leg, on the runner's read-only fixture wi18_doris.doris_select_rows (1200 rows). */
    @Test
    @EnabledIfEnvironmentVariable(named = "WDATA_E2E_DORIS_PASSWORD", matches = ".+")
    void everyRuleTypeIsCheckedOnRealDoris() throws Exception {
        String dorisHost = env("WDATA_E2E_DORIS_HOST");
        int dorisPort = Integer.parseInt(env("WDATA_E2E_DORIS_PORT"));
        String dorisDatabase = env("WDATA_E2E_DORIS_DATABASE");
        long dorisDatasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null,
            "质量执行 Doris 源", "Doris", dorisHost, dorisPort, dorisDatabase, dorisDatabase,
            env("WDATA_E2E_DORIS_USERNAME"), env("WDATA_E2E_DORIS_PASSWORD"), "disable", "synthetic", null, "1",
            List.of(Long.toString(project)))));
        long taskId = task(dorisDatasource, "doris_select_rows", List.of(
            evaluate("LEN", "LENGTH_VALIDATION", List.of("row_text"), rule("maxLength", 3), null),
            evaluate("DECIMAL", "DECIMAL_PRECISION_VALIDATION", List.of("row_id"),
                rule("scale", 0, "skipInteger", true), null),
            evaluate("CHAR_DIGIT", "CHARACTER_VALIDATION", List.of("row_text"), rule("allowedChars", List.of("1")), null),
            evaluate("CHAR_BACKSLASH", "CHARACTER_VALIDATION", List.of("row_text"),
                rule("useRegexFlag", true, "regex", "^r\\d+$"), null),
            evaluate("RANGE", "NUMERIC_RANGE_VALIDATION", List.of("row_id"), rule("minValue", 1195), null),
            evaluate("ENUM", "ENUM_VALIDATION", List.of("row_text"), rule("validValues", List.of("r0", "r1")), null),
            evaluate("GROUP", "GROUP_FIELD_COMPLETENESS", List.of("row_text", "row_id"), rule(), null),
            evaluate("TIME", "TIME_ORDER_VALIDATION", List.of("row_id"),
                rule("conditions", List.of(Map.of("leftField", "row_id", "operator", "<", "rightField", "row_id"))), null),
            evaluate("FILTERED", "ENUM_VALIDATION", List.of("row_text"), rule("validValues", List.of("r0")), "row_id < 10")));

        QualityLogDetail detail = runAndAwait(taskId);
        Map<String, Long> expected = new LinkedHashMap<>();
        expected.put("LEN", 1100L);         // r100 and longer: four characters and more
        expected.put("DECIMAL", 0L);        // every value is an integer and integers are skipped
        expected.put("CHAR_DIGIT", 1200L);  // nothing is digits only
        expected.put("CHAR_BACKSLASH", 0L); // the backslash reached the engine as \d, not as a dropped escape
        expected.put("RANGE", 1196L);       // row_id 0 .. 1195 fail the excluded bound (> 1195 passes)
        expected.put("ENUM", 1198L);
        expected.put("GROUP", 0L);
        expected.put("TIME", 1200L);
        expected.put("FILTERED", 9L);
        for (Map.Entry<String, Long> entry : expected.entrySet()) {
            EvaluateLog row = result(detail, entry.getKey());
            assertEquals("0", row.successFlag(), entry.getKey() + ": " + row.failCause());
            assertEquals(entry.getKey().equals("FILTERED") ? 10 : 1200, row.totalCount(), entry.getKey());
            assertEquals(entry.getValue().longValue(), row.problemTotal(), entry.getKey());
        }
        assertEquals("0", detail.log().successFlag(), detail.log().failCause());
        // The length rule has more failing rows than a run keeps: 1000 are stored, the count is still 1100.
        assertEquals(1000, count("SELECT count(*) FROM dpp_evaluate_error_data e JOIN dpp_evaluate_log l "
            + "ON l.id=e.evaluate_log_id WHERE l.rule_code='LEN'"));
    }

    /**
     * The character rules whose pattern ends in a dollar anchor and carries a backslash class, and a
     * user-typed pattern with both. The read-only query entry refuses those characters in the
     * statement text, so the literal builder produces them when the statement runs; the rules must
     * still tell valid rows from invalid ones, and the rules without such literals are unaffected.
     */
    private List<EvaluateInput> characterEvaluates() {
        return List.of(
            evaluate("CHAR_SPACE", "CHARACTER_VALIDATION", List.of("name"),
                rule("allowedChars", List.of("2", "3"), "ignoreNullValue", true), null),
            evaluate("CHAR_PATTERN", "CHARACTER_VALIDATION", List.of("name"),
                rule("useRegexFlag", true, "regex", "^[a-z]+\\d$", "ignoreNullValue", true), null),
            evaluate("CHAR_DIGIT", "CHARACTER_VALIDATION", List.of("name"),
                rule("useRegexFlag", true, "regex", "^\\d$", "ignoreNullValue", true), null),
            evaluate("ENUM", "ENUM_VALIDATION", List.of("name"), rule("validValues", List.of("ab cd", "a-b")), null),
            evaluate("RANGE", "NUMERIC_RANGE_VALIDATION", List.of("id"), rule("minValue", 5), null));
    }

    /** Rows: 1 'ab cd', 2 'abcd', 3 'a-b', 4 NULL, 5 '', 6 ' cd', 7 'ab<TAB>cd', 8 'a1b', 9 'ab1', 10 '7'. */
    private void assertCharacterCounts(QualityLogDetail detail) {
        assertEquals("0", detail.log().successFlag(), detail.log().failCause());
        Map<String, Long> expected = new LinkedHashMap<>();
        expected.put("CHAR_SPACE", 5L);   // 'ab cd', 'abcd', ' cd' and the tabbed name are letters and whitespace; the null passes
        expected.put("CHAR_PATTERN", 8L); // 'ab1' alone is letters then a digit
        expected.put("CHAR_DIGIT", 8L);   // '7' alone is a digit
        expected.put("ENUM", 7L);         // the null is never an error
        expected.put("RANGE", 5L);        // ids 1 to 5
        for (Map.Entry<String, Long> entry : expected.entrySet()) {
            EvaluateLog row = result(detail, entry.getKey());
            assertEquals("0", row.successFlag(), entry.getKey() + ": " + row.failCause());
            assertEquals(10, row.totalCount(), entry.getKey());
            assertEquals(entry.getValue().longValue(), row.problemTotal(), entry.getKey());
        }
    }

    @Test
    void characterRulesWithAnchorsAndBackslashClassesStillCheckRowsOnRealPostgreSQL() throws Exception {
        String table = "quality_chars" + suffix;
        try (Connection connection = source(); Statement statement = connection.createStatement()) {
            statement.execute("CREATE TABLE fixture.\"" + table + "\" (id INT PRIMARY KEY, name VARCHAR(40))");
            statement.execute("INSERT INTO fixture.\"" + table + "\" VALUES (1,'ab cd'),(2,'abcd'),(3,'a-b'),"
                + "(4,NULL),(5,''),(6,' cd'),(7,'ab' || CHR(9) || 'cd'),(8,'a1b'),(9,'ab1'),(10,'7')");
        }
        createdTables.add(table);
        assertCharacterCounts(runAndAwait(task(pgDatasource, table, characterEvaluates())));
        // A filter is the user's text, not a literal: one with a backslash, a dollar sign or a hash mark is refused when the task is saved.
        for (String filter : List.of("name ~ '^\\d+$'", "name = $$ab cd$$", "name LIKE '#%'")) {
            assertEquals(400, status(() -> task(pgDatasource, table, List.of(evaluate("F", "LENGTH_VALIDATION",
                List.of("name"), rule("maxLength", 5), filter)))), filter);
        }
    }

    /** The same rules on real Doris, on the runner's read-only fixture of names with spaces, a tab, an empty string and a null. */
    @Test
    @EnabledIfEnvironmentVariable(named = "WDATA_E2E_DORIS_PASSWORD", matches = ".+")
    void characterRulesWithAnchorsAndBackslashClassesStillCheckRowsOnRealDoris() throws Exception {
        String dorisHost = env("WDATA_E2E_DORIS_HOST");
        int dorisPort = Integer.parseInt(env("WDATA_E2E_DORIS_PORT"));
        String dorisDatabase = env("WDATA_E2E_DORIS_DATABASE");
        long dorisDatasource = Long.parseLong(datasources.create(owner, new DatasourceModels.Input(null,
            "质量字符 Doris 源", "Doris", dorisHost, dorisPort, dorisDatabase, dorisDatabase,
            env("WDATA_E2E_DORIS_USERNAME"), env("WDATA_E2E_DORIS_PASSWORD"), "disable", "synthetic", null, "1",
            List.of(Long.toString(project)))));
        assertCharacterCounts(runAndAwait(task(dorisDatasource, "doris_char_rows", characterEvaluates())));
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
