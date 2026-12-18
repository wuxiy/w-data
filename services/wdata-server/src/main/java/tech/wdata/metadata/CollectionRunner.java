package tech.wdata.metadata;

import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.datasource.DatasourceService;

/**
 * The in-process asynchronous collection run. The trigger request writes the instance row under
 * the caller's authorization, then hands the row to this runner: the run itself reads the target
 * datasource without any caller's access token, only with the tenant and project recorded on the
 * instance row. Each run discovers the datasource's registered database, upserts the {@code mc_db}
 * row, compares tables and columns into {@code mc_table} / {@code mc_column} with version logs,
 * and settles the instance with the discovered and change counts.
 */
@Component
public class CollectionRunner {
    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final DatasourceService datasources;
    private final ExecutorService executor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "metadata-collection");
        thread.setDaemon(true);
        return thread;
    });
    private final Instant startedAt = Instant.now();

    public CollectionRunner(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions,
        DatasourceService datasources) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.datasources = datasources;
    }

    /** Rows running before this process started cannot be its work; queries settle them as interrupted. */
    Instant startedAt() {
        return startedAt;
    }

    void submit(long tenantId, long instanceId, long taskId, long datasourceId, long projectId, String scope) {
        executor.submit(() -> {
            try {
                run(tenantId, instanceId, taskId, datasourceId, projectId, scope);
            } catch (Exception ex) {
                fail(tenantId, instanceId, "采集执行失败，请查看实例日志");
                Throwable cause = ex;
                while (cause.getCause() != null) cause = cause.getCause();
                log(tenantId, instanceId, taskId, "采集执行失败：" + cause.getClass().getSimpleName()
                    + " :: " + String.valueOf(cause.getMessage()).substring(0,
                        Math.min(400, String.valueOf(cause.getMessage()).length())));
            }
        });
    }

    private void run(long tenantId, long instanceId, long taskId, long datasourceId, long projectId, String scope) {
        log(tenantId, instanceId, taskId, "采集开始");
        DatasourceService.InternalTables source;
        try {
            source = datasources.discoverTablesInternal(tenantId, datasourceId, projectId);
        } catch (Exception ex) {
            // The datasource domain refuses with a fixed reason; nothing here knows the driver text.
            fail(tenantId, instanceId, "数据源不可用或已不在该项目中");
            log(tenantId, instanceId, taskId, "发现被数据源域拒绝，实例落定为失败");
            return;
        }
        String schema = "PostgreSQL".equals(source.type()) ? source.schema() : null;
        if (!scopeCovers(tenantId, taskId, scope, source.database(), schema)) {
            fail(tenantId, instanceId, "采集范围不包含该数据源登记的库");
            log(tenantId, instanceId, taskId, "采集范围与数据源登记的库不一致，实例落定为失败");
            return;
        }
        transactions.executeWithoutResult(status -> {
            MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenantId)
                .addValue("task", taskId).addValue("datasource", source.datasourceId())
                .addValue("type", source.type()).addValue("db", source.database()).addValue("schema", schema);
            jdbc.update("INSERT INTO mc_db (tenant_id,task_id,datasource_id,db_type,db_name,schema_name,"
                + "create_by,creator_id,update_by,updater_id) VALUES (:tenant,:task,:datasource,:type,:db,:schema::varchar,"
                + "'system',0,'system',0) ON CONFLICT (tenant_id, datasource_id, db_name, (COALESCE(schema_name, ''))) "
                + "WHERE del_flag='0' DO UPDATE SET task_id=:task, db_type=:type, update_by='system', "
                + "updater_id=0, update_time=CURRENT_TIMESTAMP", args);
        });
        Long dbId = jdbc.queryForObject("SELECT id FROM mc_db WHERE tenant_id=:tenant AND datasource_id=:ds "
            + "AND db_name=:db AND COALESCE(schema_name,'')=COALESCE(:schema::varchar,'') AND del_flag='0'",
            new MapSqlParameterSource("tenant", tenantId).addValue("ds", source.datasourceId())
                .addValue("db", source.database()).addValue("schema", schema), Long.class);
        CollectionCompare.Result result = new CollectionCompare(jdbc, transactions, tenantId, instanceId)
            .compare(source, dbId);
        log(tenantId, instanceId, taskId, "发现库 " + source.database() + "，表 " + result.total() + " 个（新增 "
            + result.added() + "，变更 " + result.updated() + "，删除 " + result.deleted() + "）");
        MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenantId)
            .addValue("id", instanceId).addValue("total", result.total()).addValue("added", result.added())
            .addValue("updated", result.updated()).addValue("deleted", result.deleted());
        jdbc.update("UPDATE mc_task_instance SET status='9', total_count=:total, success_count=:total, fail_count=0, "
            + "add_count=:added, update_count=:updated, del_count=:deleted, end_time=CURRENT_TIMESTAMP, "
            + "duration=GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - start_time))::bigint), "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND status='1'", args);
        log(tenantId, instanceId, taskId, "采集成功结束");
    }

    /** A custom scope only collects when it names the datasource's registered database and schema. */
    private boolean scopeCovers(long tenantId, long taskId, String scope, String database, String schema) {
        if (!"1".equals(scope)) return true;
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT db_name, schema_name FROM mc_task_scope "
            + "WHERE tenant_id=:tenant AND task_id=:task AND del_flag='0'",
            new MapSqlParameterSource("tenant", tenantId).addValue("task", taskId));
        for (Map<String, Object> row : rows) {
            boolean dbMatches = database.equals(String.valueOf(row.get("db_name")));
            Object schemaName = row.get("schema_name");
            boolean schemaMatches = schemaName == null || String.valueOf(schemaName).equals(schema);
            if (dbMatches && schemaMatches) return true;
        }
        return false;
    }

    private void fail(long tenantId, long instanceId, String cause) {
        MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenantId)
            .addValue("id", instanceId).addValue("cause", cause);
        jdbc.update("UPDATE mc_task_instance SET status='2', fail_cause=:cause, end_time=CURRENT_TIMESTAMP, "
            + "duration=GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - start_time))::bigint), "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND status='1'", args);
    }

    private void log(long tenantId, long instanceId, long taskId, String content) {
        try {
            jdbc.update("INSERT INTO mc_task_instance_log (tenant_id,task_instance_id,task_id,log_content) "
                + "VALUES (:tenant,:instance,:task,:content)",
                new MapSqlParameterSource("tenant", tenantId).addValue("instance", instanceId)
                    .addValue("task", taskId).addValue("content", content));
        } catch (Exception ignored) {
            // A log row must never fail the run itself.
        }
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }
}
