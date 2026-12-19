package tech.wdata.quality;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.quality.QualityModels.EvaluateLog;
import tech.wdata.quality.QualityModels.Id;
import tech.wdata.quality.QualityModels.LogQuery;
import tech.wdata.quality.QualityModels.Page;
import tech.wdata.quality.QualityModels.QualityLog;
import tech.wdata.quality.QualityModels.AssetResult;
import tech.wdata.quality.QualityModels.ProblemPage;
import tech.wdata.quality.QualityModels.ProblemRow;
import tech.wdata.quality.QualityModels.QualityLogDetail;
import tech.wdata.quality.QualityModels.RemarkInput;
import tech.wdata.quality.QualityModels.SpotCheck;
import tech.wdata.quality.QualityModels.Task;
import tech.wdata.security.IdentityClient.Principal;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import static tech.wdata.quality.QualitySupport.args;
import static tech.wdata.quality.QualitySupport.conflict;
import static tech.wdata.quality.QualitySupport.notFound;
import static tech.wdata.quality.QualitySupport.parseId;

/**
 * Executions of quality tasks (menu 2563): the trigger, which writes the run row under the caller's
 * authorization, and the run list and detail. The run itself is {@link QualityRunner}'s.
 */
@Service
public class QualityLogService {
    private static final String INDEX = "da:qualityLog:index";
    private static final String ONCE = "da:qualityTask:once";
    private static final String EDIT = "da:qualityLog:edit";
    private static final String SPOT = "da:qualityLog:spotCheck";
    private static final String TASK_INDEX = "da:qualityTask:index";
    private static final TypeReference<Map<String, Object>> OBJECT = new TypeReference<>() {};
    private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {};
    private static final RowMapper<Task> TASK = (rs, row) -> new Task(rs.getString("id"), rs.getString("task_name"),
        rs.getString("cat_code"), rs.getString("contact_id"), rs.getString("description"), rs.getString("asset_flag"),
        rs.getString("asset_id"), rs.getString("create_by"), QualitySupport.of(rs, "create_time"),
        rs.getString("update_by"), QualitySupport.of(rs, "update_time"));
    private static final String LOG_COLUMNS = "id, quality_id, name, success_flag, start_time, end_time, "
        + "CASE WHEN end_time IS NULL THEN NULL ELSE EXTRACT(EPOCH FROM (end_time - start_time))::int END "
        + "AS duration, problem_data, fail_cause, trigger_by, project_id";
    private static final RowMapper<QualityLog> LOG = (rs, row) -> new QualityLog(rs.getString("id"),
        rs.getString("quality_id"), rs.getString("name"), rs.getString("success_flag"),
        QualitySupport.of(rs, "start_time"), QualitySupport.of(rs, "end_time"),
        rs.getObject("duration") == null ? null : rs.getInt("duration"),
        rs.getObject("problem_data") == null ? null : rs.getLong("problem_data"), rs.getString("fail_cause"),
        rs.getString("trigger_by"), rs.getString("project_id"));

    private final NamedParameterJdbcTemplate jdbc;
    private final DatasourceService datasources;
    private final QualityRunner runner;
    private final ObjectMapper json;
    private final RowMapper<EvaluateLog> evaluate;

    public QualityLogService(NamedParameterJdbcTemplate jdbc, DatasourceService datasources, QualityRunner runner,
        ObjectMapper json) {
        this.jdbc = jdbc;
        this.datasources = datasources;
        this.runner = runner;
        this.json = json;
        this.evaluate = (rs, row) -> new EvaluateLog(rs.getString("id"), rs.getString("evaluate_id"),
            rs.getString("table_name"), rs.getString("column_name"), rs.getString("rule_code"),
            rs.getString("rule_name"), rs.getString("rule_type"), rs.getString("rule_description"),
            json.readValue(rs.getString("rule"), OBJECT), rs.getLong("total_count"), rs.getLong("problem_total"),
            rs.getString("success_flag"), rs.getString("fail_cause"), QualitySupport.of(rs, "check_date"));
    }

    /** The trigger: one running execution per task is a database constraint; a second trigger is a 409. */
    public Id trigger(Principal principal, long taskId, long projectId) {
        principal.require(ONCE);
        Optional<String> name = taskName(principal, taskId);
        if (name.isEmpty()) throw notFound();
        // The caller must be able to discover every object's datasource in the project, as for any read of
        // a target: the checks of discovery, nothing relaxed for the run that follows.
        List<Long> datasourceIds = jdbc.queryForList("SELECT datasource_id FROM dpp_quality_task_obj "
            + "WHERE tenant_id=:tenant AND task_id=:task", args(principal).addValue("task", taskId), Long.class);
        if (datasourceIds.isEmpty()) throw notFound();
        Set<Long> discoverable = datasources.discoverable(principal, projectId).stream()
            .map(DatasourceService.Discoverable::id).collect(java.util.stream.Collectors.toSet());
        if (!discoverable.containsAll(datasourceIds)) throw notFound();
        // A run left running by a previous process settles first, or it would hold the task's single slot.
        settleInterrupted(principal.tenantId());
        long logId;
        try {
            logId = jdbc.queryForObject("INSERT INTO dpp_quality_log (tenant_id, quality_id, name, success_flag, "
                + "trigger_by, project_id, create_by, creator_id, update_by, updater_id) VALUES (:tenant, :task, "
                + ":name, '2', :user, :project, :actor, :user, :actor, :user) RETURNING id",
                args(principal).addValue("task", taskId).addValue("name", name.get()).addValue("project", projectId),
                Long.class);
        } catch (DataIntegrityViolationException ex) {
            throw conflict("任务正在执行中，请等待本次执行结束");
        }
        runner.submit(principal.tenantId(), logId, taskId, projectId);
        return new Id(Long.toString(logId));
    }

    public Page<QualityLog> list(Principal principal, LogQuery query) {
        principal.require(INDEX);
        settleInterrupted(principal.tenantId());
        int page = Math.max(1, query.page());
        int size = Math.min(100, Math.max(1, query.size()));
        MapSqlParameterSource args = args(principal).addValue("limit", size).addValue("offset", (page - 1) * size);
        StringBuilder where = new StringBuilder(" WHERE l.tenant_id=:tenant AND l.del_flag='0'");
        if (query.taskId() != null && !query.taskId().isBlank()) {
            where.append(" AND l.quality_id=:task");
            args.addValue("task", parseId(query.taskId()));
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM dpp_quality_log l" + where, args, Long.class);
        List<QualityLog> rows = jdbc.query("SELECT " + LOG_COLUMNS + " FROM dpp_quality_log l" + where
            + " ORDER BY l.start_time DESC, l.id DESC LIMIT :limit OFFSET :offset", args, LOG);
        return new Page<>(rows, total == null ? 0 : total);
    }

    public QualityLogDetail detail(Principal principal, long logId) {
        principal.require(INDEX);
        QualityLog log;
        try {
            log = jdbc.queryForObject("SELECT " + LOG_COLUMNS + " FROM dpp_quality_log l WHERE l.tenant_id=:tenant "
                + "AND l.id=:id AND l.del_flag='0'", args(principal).addValue("id", logId), LOG);
        } catch (EmptyResultDataAccessException ex) {
            throw notFound();
        }
        List<EvaluateLog> evaluates = jdbc.query("SELECT id, evaluate_id, table_name, column_name, rule_code, "
            + "rule_name, rule_type, rule_description, rule::text AS rule, total_count, problem_total, success_flag, "
            + "fail_cause, check_date FROM dpp_evaluate_log WHERE tenant_id=:tenant AND quality_log_id=:log "
            + "AND del_flag='0' ORDER BY id", args(principal).addValue("log", logId), evaluate);
        return new QualityLogDetail(log, evaluates);
    }

    /** One page of a rule's problem rows, in the order the check stored them. */
    public ProblemPage problems(Principal principal, long logId, long evaluateLogId, int page, int size) {
        principal.require(INDEX);
        Map<String, Object> result = evaluateLog(principal, logId, evaluateLogId);
        int safePage = Math.max(1, page);
        int safeSize = Math.min(100, Math.max(1, size));
        MapSqlParameterSource scope = args(principal).addValue("evaluateLog", evaluateLogId);
        Long total = jdbc.queryForObject("SELECT count(*) FROM dpp_evaluate_error_data WHERE tenant_id=:tenant "
            + "AND evaluate_log_id=:evaluateLog AND del_flag='0'", scope, Long.class);
        List<ProblemRow> rows = jdbc.query("SELECT id, rule_code, row_data::text AS row_data, ignored_flag, remark "
            + "FROM dpp_evaluate_error_data WHERE tenant_id=:tenant AND evaluate_log_id=:evaluateLog "
            + "AND del_flag='0' ORDER BY id LIMIT :limit OFFSET :offset",
            new MapSqlParameterSource(scope.getValues()).addValue("limit", safeSize)
                .addValue("offset", (safePage - 1) * safeSize),
            (rs, row) -> new ProblemRow(rs.getString("id"), rs.getString("rule_code"),
                json.readValue(rs.getString("row_data"), OBJECT), rs.getString("ignored_flag"), rs.getString("remark")));
        return new ProblemPage(rows, total == null ? 0 : total, readColumns(result.get("row_columns")));
    }

    /** A reader's note on one problem row: the remark and the ignore flag. Nothing else of a row is editable. */
    public void updateProblem(Principal principal, long problemId, RemarkInput input) {
        principal.require(EDIT);
        if (input == null || (input.remark() != null && input.remark().length() > 512)
            || (input.ignoredFlag() != null && !List.of("0", "1").contains(input.ignoredFlag()))
            || (input.remark() == null && input.ignoredFlag() == null)) {
            throw tech.wdata.quality.QualitySupport.bad("表单字段无效，请检查后重试");
        }
        // A field the request omits keeps its stored value; a remark given as blank clears it.
        MapSqlParameterSource args = args(principal).addValue("id", problemId);
        StringBuilder set = new StringBuilder();
        if (input.remark() != null) {
            set.append("remark=:remark, ");
            args.addValue("remark", input.remark().isBlank() ? null : input.remark().strip());
        }
        if (input.ignoredFlag() != null) {
            set.append("ignored_flag=:ignored, ");
            args.addValue("ignored", input.ignoredFlag());
        }
        int changed = jdbc.update("UPDATE dpp_evaluate_error_data SET " + set
            + "update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
            + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", args);
        if (changed != 1) throw notFound();
    }

    /**
     * Reads the failing rows or the passing rows of one checked rule, through the read-only query entry
     * with the caller and the current project: the caller must be able to discover the rule's datasource
     * in the project, as for any read of a target.
     */
    public SpotCheck spotCheck(Principal principal, long logId, long evaluateLogId, long projectId, boolean passing) {
        principal.require(SPOT);
        Map<String, Object> result = evaluateLog(principal, logId, evaluateLogId);
        if (!"0".equals(String.valueOf(result.get("success_flag")))) {
            throw tech.wdata.quality.QualitySupport.bad("这条规则没有完成核对，没有可抽查的数据");
        }
        Object datasourceId = result.get("datasource_id");
        Object columnsJson = result.get("rule_columns");
        if (datasourceId == null || columnsJson == null) {
            throw tech.wdata.quality.QualitySupport.bad("这条结果没有抽查所需的上下文");
        }
        String type = null;
        for (DatasourceService.Discoverable source : datasources.discoverable(principal, projectId)) {
            if (source.id() == ((Number) datasourceId).longValue()) type = source.type();
        }
        if (type == null) throw notFound();
        final String dialect = type;
        List<String> columns = json.readValue((String) columnsJson, STRING_LIST);
        List<String> quoted = columns.stream().map(column -> QualityRules.quote(dialect, column)).toList();
        Map<String, Object> rule = json.readValue((String) result.get("rule"), OBJECT);
        String ruleType = String.valueOf(result.get("rule_type"));
        String condition = passing
            ? QualityRules.validCondition(dialect, ruleType, columns, quoted, rule)
            : QualityRules.errorCondition(dialect, ruleType, columns, quoted, rule);
        String filter = result.get("where_clause") == null ? null : String.valueOf(result.get("where_clause"));
        String table = QualityRules.quote(dialect, String.valueOf(result.get("table_name")));
        tech.wdata.datasource.SelectExecution execution = datasources.select(principal, projectId,
            ((Number) datasourceId).longValue(),
            passing ? QualityRules.passingStatement(table, condition, filter)
                : QualityRules.failingStatement(table, condition, filter), 100);
        if (execution.outcome() != tech.wdata.datasource.SelectOutcome.COMPLETED || execution.selection() == null) {
            throw tech.wdata.quality.QualitySupport.bad("抽查未能完成：" + execution.reason());
        }
        return new SpotCheck(execution.selection().columns(), execution.selection().rows(),
            execution.selection().truncated());
    }

    /** The quality tasks created for an asset, each with its latest execution and that execution's results. */
    public List<AssetResult> assetResults(Principal principal, long assetId) {
        principal.require(TASK_INDEX);
        List<Task> tasks = jdbc.query("SELECT id, task_name, cat_code, contact_id, description, asset_flag, asset_id, "
            + "create_by, create_time, update_by, update_time FROM dpp_quality_task WHERE tenant_id=:tenant "
            + "AND asset_flag='1' AND asset_id=:asset AND del_flag='0' ORDER BY create_time DESC, id DESC",
            args(principal).addValue("asset", assetId), TASK);
        List<AssetResult> results = new java.util.ArrayList<>();
        for (Task task : tasks) {
            List<QualityLog> latest = jdbc.query("SELECT " + LOG_COLUMNS + " FROM dpp_quality_log l "
                + "WHERE l.tenant_id=:tenant AND l.quality_id=:task AND l.del_flag='0' "
                + "ORDER BY l.start_time DESC, l.id DESC LIMIT 1",
                args(principal).addValue("task", Long.parseLong(task.id())), LOG);
            QualityLog log = latest.isEmpty() ? null : latest.get(0);
            List<EvaluateLog> evaluates = log == null ? List.of()
                : jdbc.query("SELECT id, evaluate_id, table_name, column_name, rule_code, rule_name, rule_type, "
                    + "rule_description, rule::text AS rule, total_count, problem_total, success_flag, fail_cause, "
                    + "check_date FROM dpp_evaluate_log WHERE tenant_id=:tenant AND quality_log_id=:log "
                    + "AND del_flag='0' ORDER BY id",
                    args(principal).addValue("log", Long.parseLong(log.id())), evaluate);
            results.add(new AssetResult(task, log, evaluates));
        }
        return results;
    }

    /** The result row of one rule of one execution of the caller's tenant; 404 when it is out of reach. */
    private Map<String, Object> evaluateLog(Principal principal, long logId, long evaluateLogId) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT success_flag, datasource_id, where_clause, "
            + "rule_columns::text AS rule_columns, rule::text AS rule, rule_type, table_name, row_columns::text "
            + "AS row_columns FROM dpp_evaluate_log WHERE tenant_id=:tenant AND id=:id AND quality_log_id=:log "
            + "AND del_flag='0'", args(principal).addValue("id", evaluateLogId).addValue("log", logId));
        if (rows.isEmpty()) throw notFound();
        return rows.get(0);
    }

    private List<String> readColumns(Object jsonText) {
        return jsonText == null ? List.of() : json.readValue(String.valueOf(jsonText), STRING_LIST);
    }

    /** Runs left behind by a previous process settle as interrupted the next time anyone looks. */
    private void settleInterrupted(long tenantId) {
        jdbc.update("UPDATE dpp_quality_log SET success_flag='3', fail_cause='业务服务重启，执行中断', "
            + "end_time=CURRENT_TIMESTAMP, update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant "
            + "AND success_flag='2' AND start_time < :started", args(tenantId)
                .addValue("started", java.sql.Timestamp.from(runner.startedAt())));
    }

    private Optional<String> taskName(Principal principal, long taskId) {
        return jdbc.queryForList("SELECT task_name FROM dpp_quality_task WHERE tenant_id=:tenant AND id=:id "
            + "AND del_flag='0'", args(principal).addValue("id", taskId), String.class).stream().findFirst();
    }
}
