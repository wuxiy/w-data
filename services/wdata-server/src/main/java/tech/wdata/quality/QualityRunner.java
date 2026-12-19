package tech.wdata.quality;

import jakarta.annotation.PreDestroy;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DatasourceService.InternalTable;
import tech.wdata.datasource.DatasourceService.InternalTables;
import tech.wdata.datasource.SelectExecution;
import tech.wdata.datasource.SelectOutcome;
import tech.wdata.datasource.Selection;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * The in-process asynchronous execution of a quality task. The trigger request writes the run row
 * under the caller's authorization; the run itself carries no access token and reads each target
 * datasource only through the datasource domain's caller-less entries, which accept a datasource
 * that is enabled and still assigned to the project recorded on the run.
 *
 * <p>Each rule is checked on its own: a rule that fails to check is recorded as failed while the
 * others are checked as usual, and the run as a whole is recorded as failed. A rule's result row
 * and its failing rows are written together as soon as the rule is done.
 */
@Component
public class QualityRunner {
    /** The failing rows a run keeps per rule; the count comes from the check statement itself. */
    static final int DETAIL_ROWS = 1000;
    private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {};
    private static final TypeReference<Map<String, Object>> OBJECT = new TypeReference<>() {};
    private static final RowMapper<ObjectRow> OBJECT_ROW = (rs, row) -> new ObjectRow(rs.getLong("id"),
        rs.getLong("datasource_id"), rs.getString("table_name"));
    private static final RowMapper<EvaluateRow> EVALUATE_ROW = (rs, row) -> new EvaluateRow(rs.getLong("id"),
        rs.getLong("obj_id"), rs.getString("rule_code"), rs.getString("rule_name"), rs.getString("rule_type"),
        rs.getString("rule_description"), rs.getString("rule"), rs.getString("eva_column"),
        rs.getString("where_clause"));

    private record ObjectRow(long id, long datasourceId, String tableName) {}

    private record EvaluateRow(long id, long objectId, String ruleCode, String ruleName, String ruleType,
        String ruleDescription, String ruleJson, String columnsJson, String whereClause) {}

    /** A datasource as the run was allowed to see it, or the fixed reason it was refused. */
    private record Attempt(InternalTables tables, String refusal) {

        static Attempt refused(String refusal) {
            return new Attempt(null, refusal);
        }
    }

    /**
     * What one rule's check came to: the counts when it was checked, else the fixed reason it was not;
     * with what a later spot check needs to rebuild the statements (the datasource and the filter).
     */
    private record Outcome(long total, long problems, String cause, List<Map<String, Object>> rows,
        Long datasourceId, String filter) {

        static final Outcome NONE = new Outcome(0, 0, null, List.of(), null, null);

        /** A rule that was not checked, for the given fixed reason. */
        Outcome with(String reason) {
            return new Outcome(0, 0, reason, List.of(), datasourceId, filter);
        }

        boolean checked() {
            return cause == null;
        }
    }

    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final DatasourceService datasources;
    private final ObjectMapper json;
    private final ExecutorService executor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "quality-execution");
        thread.setDaemon(true);
        return thread;
    });
    private final Instant startedAt = Instant.now();

    public QualityRunner(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions,
        DatasourceService datasources, ObjectMapper json) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.datasources = datasources;
        this.json = json;
    }

    /** Runs still marked running from before this process started cannot be its work; they settle as interrupted. */
    Instant startedAt() {
        return startedAt;
    }

    void submit(long tenantId, long logId, long taskId, long projectId) {
        executor.submit(() -> {
            try {
                run(tenantId, logId, taskId, projectId);
            } catch (Exception ex) {
                settle(tenantId, logId, "1", 0, "执行失败");
            }
        });
    }

    private void run(long tenantId, long logId, long taskId, long projectId) {
        List<ObjectRow> objects = jdbc.query("SELECT id, datasource_id, table_name FROM dpp_quality_task_obj "
            + "WHERE tenant_id=:tenant AND task_id=:task ORDER BY sort_order, id",
            params(tenantId).addValue("task", taskId), OBJECT_ROW);
        List<EvaluateRow> evaluates = jdbc.query("SELECT e.id, e.obj_id, e.rule_code, e.rule_name, e.rule_type, "
            + "e.rule_description, e.rule::text AS rule, e.eva_column::text AS eva_column, e.where_clause "
            + "FROM dpp_quality_task_evaluate e WHERE e.tenant_id=:tenant AND e.task_id=:task "
            + "ORDER BY e.sort_order, e.id", params(tenantId).addValue("task", taskId), EVALUATE_ROW);

        Map<Long, ObjectRow> objectById = new HashMap<>();
        for (ObjectRow object : objects) objectById.put(object.id(), object);
        Map<Long, Attempt> attempts = new HashMap<>();
        long problems = 0;
        int failed = 0;
        for (EvaluateRow evaluate : evaluates) {
            ObjectRow object = objectById.get(evaluate.objectId());
            Attempt attempt = object == null ? null
                : attempts.computeIfAbsent(object.datasourceId(), id -> discover(tenantId, projectId, id));
            Outcome outcome = check(tenantId, projectId, evaluate, object, attempt);
            if (outcome.checked()) problems += outcome.problems();
            else failed++;
            record(tenantId, taskId, logId, evaluate, object, outcome);
        }
        settle(tenantId, logId, failed == 0 ? "0" : "1", problems, failed == 0 ? null : failed + " 条规则核对失败");
    }

    private Attempt discover(long tenantId, long projectId, long datasourceId) {
        try {
            return new Attempt(datasources.discoverTablesInternal(tenantId, datasourceId, projectId), null);
        } catch (ResponseStatusException ex) {
            // The datasource domain refused with a status only; the run records its own fixed wording.
            return Attempt.refused("数据源不可用或已不在该项目中");
        }
    }

    private Outcome check(long tenantId, long projectId, EvaluateRow evaluate, ObjectRow object, Attempt attempt) {
        if (object == null) return Outcome.NONE.with("评测规则的稽查对象已不存在");
        if (attempt.refusal() != null) return Outcome.NONE.with(attempt.refusal());
        InternalTable table = attempt.tables().tables().stream()
            .filter(info -> info.name().equals(object.tableName())).findFirst().orElse(null);
        if (table == null) return Outcome.NONE.with("稽查的表不存在或不可发现");
        List<String> columns = json.readValue(evaluate.columnsJson(), STRING_LIST);
        for (String column : columns) {
            if (table.columns().stream().noneMatch(info -> info.name().equals(column))) {
                return Outcome.NONE.with("检查字段不存在或不可发现");
            }
        }
        String filter = evaluate.whereClause() == null || evaluate.whereClause().isBlank() ? null
            : evaluate.whereClause().strip();
        Long datasourceId = object.datasourceId();
        if (filter != null) {
            try {
                datasources.requireFilterFragment(filter);
            } catch (ResponseStatusException ex) {
                return Outcome.NONE.with("过滤条件无效");
            }
        }
        String dialect = attempt.tables().type();
        String quotedTable = QualityRules.quote(dialect, table.name());
        List<String> quoted = columns.stream().map(column -> QualityRules.quote(dialect, column)).toList();
        Map<String, Object> rule = json.readValue(evaluate.ruleJson(), OBJECT);
        String failing = QualityRules.errorCondition(dialect, evaluate.ruleType(), columns, quoted, rule);

        SelectExecution count = query(tenantId, projectId, datasourceId,
            QualityRules.countStatement(quotedTable, failing, filter), 1);
        Outcome unchecked = new Outcome(0, 0, null, List.of(), datasourceId, filter);
        if (count == null) return unchecked.with("核对语句未被接受");
        if (count.outcome() != SelectOutcome.COMPLETED || count.selection() == null
            || count.selection().rows().isEmpty()) {
            return unchecked.with("核对未能完成：" + count.reason());
        }
        List<String> counted = count.selection().rows().get(0);
        long total = whole(counted.get(0));
        long problems = whole(counted.get(1));
        if (problems == 0) return new Outcome(total, 0, null, List.of(), datasourceId, filter);

        SelectExecution detail = query(tenantId, projectId, datasourceId,
            QualityRules.failingStatement(quotedTable, failing, filter), DETAIL_ROWS);
        if (detail == null) return unchecked.with("问题数据未能取回");
        if (detail.outcome() != SelectOutcome.COMPLETED || detail.selection() == null) {
            return unchecked.with("问题数据未能取回：" + detail.reason());
        }
        return new Outcome(total, problems, null, rows(detail.selection()), datasourceId, filter);
    }

    /** Null when the datasource domain refused the statement before running it (a rule or an authorization). */
    private SelectExecution query(long tenantId, long projectId, long datasourceId, String statement, int maxRows) {
        try {
            return datasources.selectInternal(tenantId, projectId, datasourceId, statement, maxRows);
        } catch (ResponseStatusException ex) {
            return null;
        }
    }

    private static List<Map<String, Object>> rows(Selection selection) {
        List<String> names = selection.columns().stream().map(Selection.SelectionColumn::name).toList();
        List<Map<String, Object>> rows = new ArrayList<>(selection.rows().size());
        for (List<String> row : selection.rows()) {
            Map<String, Object> data = new LinkedHashMap<>();
            for (int i = 0; i < names.size(); i++) data.put(names.get(i), row.get(i));
            rows.add(data);
        }
        return rows;
    }

    /** One result row per rule with the rule's form as it was checked; its failing rows go in the same transaction. */
    private void record(long tenantId, long taskId, long logId, EvaluateRow evaluate, ObjectRow object,
        Outcome outcome) {
        List<String> columns = json.readValue(evaluate.columnsJson(), STRING_LIST);
        List<String> rowColumns = outcome.rows().isEmpty() ? List.of()
            : List.copyOf(outcome.rows().get(0).keySet());
        transactions.executeWithoutResult(status -> {
            long evaluateLogId = jdbc.queryForObject("INSERT INTO dpp_evaluate_log (tenant_id, task_id, "
                + "quality_log_id, evaluate_id, table_name, column_name, rule_code, rule_name, rule_type, "
                + "rule_description, rule, total_count, problem_total, success_flag, fail_cause, row_columns, "
                + "check_date, datasource_id, where_clause, rule_columns, create_by, creator_id, update_by, "
                + "updater_id) "
                + "VALUES (:tenant, :task, :log, :evaluate, :table, :column, :ruleCode, :ruleName, :ruleType, "
                + ":ruleDescription, :rule::jsonb, :total, :problems, :flag, :cause, :rowColumns::jsonb, "
                + "CURRENT_TIMESTAMP, :datasource::bigint, :filter, :ruleColumns::jsonb, 'system', 0, 'system', 0) "
                + "RETURNING id", params(tenantId).addValue("task", taskId).addValue("log", logId)
                .addValue("evaluate", evaluate.id()).addValue("table", object == null ? null : object.tableName())
                .addValue("column", String.join(", ", columns)).addValue("ruleCode", evaluate.ruleCode())
                .addValue("ruleName", evaluate.ruleName()).addValue("ruleType", evaluate.ruleType())
                .addValue("ruleDescription", evaluate.ruleDescription()).addValue("rule", evaluate.ruleJson())
                .addValue("total", outcome.total()).addValue("problems", outcome.problems())
                .addValue("flag", outcome.checked() ? "0" : "1").addValue("cause", outcome.cause())
                .addValue("rowColumns", rowColumns.isEmpty() ? null : json.writeValueAsString(rowColumns))
                .addValue("datasource", outcome.datasourceId()).addValue("filter", outcome.filter())
                .addValue("ruleColumns", json.writeValueAsString(columns)), Long.class);
            for (Map<String, Object> row : outcome.rows()) {
                jdbc.update("INSERT INTO dpp_evaluate_error_data (tenant_id, task_id, quality_log_id, "
                    + "evaluate_log_id, rule_code, row_data, create_by, creator_id, update_by, updater_id) "
                    + "VALUES (:tenant, :task, :log, :evaluateLog, :ruleCode, :rowData::jsonb, 'system', 0, "
                    + "'system', 0)", params(tenantId).addValue("task", taskId).addValue("log", logId)
                    .addValue("evaluateLog", evaluateLogId).addValue("ruleCode", evaluate.ruleCode())
                    .addValue("rowData", json.writeValueAsString(row)));
            }
        });
    }

    private void settle(long tenantId, long logId, String flag, long problems, String cause) {
        jdbc.update("UPDATE dpp_quality_log SET success_flag=:flag, problem_data=:problems, fail_cause=:cause, "
            + "end_time=CURRENT_TIMESTAMP, update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id "
            + "AND success_flag='2'", params(tenantId).addValue("id", logId).addValue("flag", flag)
                .addValue("problems", problems).addValue("cause", cause));
    }

    private static MapSqlParameterSource params(long tenantId) {
        return new MapSqlParameterSource("tenant", tenantId);
    }

    private static long whole(String value) {
        return new BigDecimal(value == null ? "0" : value).longValueExact();
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }
}
