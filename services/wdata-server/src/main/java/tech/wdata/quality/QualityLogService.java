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
import tech.wdata.quality.QualityModels.QualityLogDetail;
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
    private static final TypeReference<Map<String, Object>> OBJECT = new TypeReference<>() {};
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
