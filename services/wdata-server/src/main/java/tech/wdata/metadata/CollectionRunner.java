package tech.wdata.metadata;

import jakarta.annotation.PreDestroy;
import java.time.Instant;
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
 * instance row. Slice 3 records databases; the table compare lands with slice 4 in the same path.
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

    void submit(long tenantId, long instanceId, long taskId, long datasourceId, long projectId) {
        executor.submit(() -> {
            try {
                run(tenantId, instanceId, taskId, datasourceId, projectId);
            } catch (Exception ex) {
                fail(tenantId, instanceId, "采集执行失败，请查看实例日志");
                log(tenantId, instanceId, taskId, "采集执行失败：" + ex.getClass().getSimpleName());
            }
        });
    }

    private void run(long tenantId, long instanceId, long taskId, long datasourceId, long projectId) {
        log(tenantId, instanceId, taskId, "采集开始");
        DatasourceService.InternalDatabase source;
        try {
            source = datasources.discoverSchemasInternal(tenantId, datasourceId, projectId);
        } catch (Exception ex) {
            // The datasource domain refuses with a fixed reason; nothing here knows the driver text.
            fail(tenantId, instanceId, "数据源不可用或已不在该项目中");
            log(tenantId, instanceId, taskId, "发现被数据源域拒绝，实例落定为失败");
            return;
        }
        if (source.schemas().isEmpty()) {
            fail(tenantId, instanceId, "数据源上没有可发现的库");
            log(tenantId, instanceId, taskId, "发现被数据源域拒绝，实例落定为失败");
            return;
        }
        transactions.executeWithoutResult(status -> {
            String schema = "PostgreSQL".equals(source.type()) ? source.schema() : null;
            for (String found : source.schemas()) {
                MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenantId)
                    .addValue("task", taskId).addValue("datasource", source.datasourceId())
                    .addValue("type", source.type()).addValue("db", source.database()).addValue("schema", schema);
                jdbc.update("INSERT INTO mc_db (tenant_id,task_id,datasource_id,db_type,db_name,schema_name,"
                    + "create_by,creator_id,update_by,updater_id) VALUES (:tenant,:task,:datasource,:type,:db,:schema::varchar,"
                    + "'system',0,'system',0) ON CONFLICT (tenant_id, datasource_id, db_name, (COALESCE(schema_name, ''))) "
                    + "WHERE del_flag='0' DO UPDATE SET task_id=:task, db_type=:type, update_by='system', "
                    + "updater_id=0, update_time=CURRENT_TIMESTAMP", args);
            }
            log(tenantId, instanceId, taskId, "发现 " + source.schemas().size() + " 个库，已写入元数据");
        });
        MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenantId)
            .addValue("id", instanceId).addValue("total", source.schemas().size());
        jdbc.update("UPDATE mc_task_instance SET status='9', total_count=:total, success_count=:total, "
            + "fail_count=0, end_time=CURRENT_TIMESTAMP, duration=GREATEST(0, EXTRACT(EPOCH FROM "
            + "(CURRENT_TIMESTAMP - start_time))::bigint), update_time=CURRENT_TIMESTAMP "
            + "WHERE tenant_id=:tenant AND id=:id AND status='1'", args);
        log(tenantId, instanceId, taskId, "采集成功结束");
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
