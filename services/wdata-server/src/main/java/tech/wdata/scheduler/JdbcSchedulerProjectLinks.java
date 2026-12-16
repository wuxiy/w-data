package tech.wdata.scheduler;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.scheduler.SchedulerProjectSynchronizer.Attempt;

/** Sole reader and writer of the scheduler association table; wired whether or not the integration is. */
@Component
public class JdbcSchedulerProjectLinks implements SchedulerProjectLinks {
    private final NamedParameterJdbcTemplate jdbc;

    public JdbcSchedulerProjectLinks(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void open(long tenantId, long projectId) {
        jdbc.update("INSERT INTO wdata_scheduler_project (tenant_id,project_id) VALUES (:tenant,:project)",
            args(tenantId, projectId));
    }

    @Override
    public int requestRecheck(long tenantId, long projectId) {
        return jdbc.update("UPDATE wdata_scheduler_project SET status='UNKNOWN',reason=NULL,"
            + "checked_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND project_id=:project "
            + "AND status IN ('UNKNOWN','FAILED')", args(tenantId, projectId));
    }

    @Override
    public List<String> statuses(long tenantId, long projectId) {
        return jdbc.queryForList("SELECT status FROM wdata_scheduler_project WHERE tenant_id=:tenant "
            + "AND project_id=:project", args(tenantId, projectId), String.class);
    }

    @Override
    public Map<Long, String> statusesOf(long tenantId, Collection<Long> projectIds) {
        Map<Long, String> statuses = new HashMap<>();
        jdbc.query("SELECT project_id,status FROM wdata_scheduler_project WHERE tenant_id=:tenant "
            + "AND project_id IN (:ids)", new MapSqlParameterSource("tenant", tenantId).addValue("ids", projectIds),
            rs -> {
                statuses.put(rs.getLong("project_id"), rs.getString("status"));
            });
        return statuses;
    }

    List<Attempt> pending() {
        return jdbc.query("SELECT tenant_id,project_id,remote_key FROM wdata_scheduler_project "
            + "WHERE status='PENDING' ORDER BY created_at,project_id", new MapSqlParameterSource(),
            (rs, n) -> new Attempt(rs.getLong("tenant_id"), rs.getLong("project_id"),
                rs.getObject("remote_key", UUID.class), UUID.randomUUID()));
    }

    int markUnknown(Attempt attempt, String targetId) {
        return jdbc.update("UPDATE wdata_scheduler_project SET status='UNKNOWN',target_id=:target,"
            + "attempt_id=:attempt,attempted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP "
            + "WHERE tenant_id=:tenant AND project_id=:project AND status='PENDING'", parameters(attempt, targetId));
    }

    List<Attempt> unknown(String targetId) {
        return jdbc.query("SELECT tenant_id,project_id,remote_key,attempt_id FROM wdata_scheduler_project "
            + "WHERE status='UNKNOWN' AND target_id=:target AND (checked_at IS NULL OR checked_at < "
            + "CURRENT_TIMESTAMP - INTERVAL '30 seconds') ORDER BY checked_at NULLS FIRST,created_at",
            new MapSqlParameterSource("target", targetId),
            (rs, n) -> new Attempt(rs.getLong("tenant_id"), rs.getLong("project_id"),
                rs.getObject("remote_key", UUID.class), rs.getObject("attempt_id", UUID.class)));
    }

    boolean touch(Attempt attempt, String targetId) {
        List<Long> locked = jdbc.queryForList("SELECT project_id FROM wdata_scheduler_project "
            + "WHERE tenant_id=:tenant AND project_id=:project AND status='UNKNOWN' AND target_id=:target "
            + "AND attempt_id=:attempt FOR UPDATE SKIP LOCKED", parameters(attempt, targetId), Long.class);
        if (locked.isEmpty()) return false;
        jdbc.update("UPDATE wdata_scheduler_project SET checked_at=CURRENT_TIMESTAMP WHERE tenant_id=:tenant "
            + "AND project_id=:project AND status='UNKNOWN' AND target_id=:target AND attempt_id=:attempt",
            parameters(attempt, targetId));
        return true;
    }

    int link(Attempt attempt, String remoteCode, String targetId) {
        return jdbc.update("UPDATE wdata_scheduler_project SET status='LINKED',remote_code=:code,"
            + "reason=NULL,checked_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=:tenant "
            + "AND project_id=:project AND status='UNKNOWN' AND target_id=:target AND attempt_id=:attempt",
            parameters(attempt, targetId).addValue("code", Long.parseLong(remoteCode)));
    }

    void reason(Attempt attempt, String status, String reason, String targetId) {
        jdbc.update("UPDATE wdata_scheduler_project SET status=:status,reason=:reason,"
            + "checked_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=:tenant "
            + "AND project_id=:project AND status='UNKNOWN' AND target_id=:target AND attempt_id=:attempt",
            parameters(attempt, targetId).addValue("status", status).addValue("reason", reason));
    }

    private static MapSqlParameterSource args(long tenantId, long projectId) {
        return new MapSqlParameterSource("tenant", tenantId).addValue("project", projectId);
    }

    private static MapSqlParameterSource parameters(Attempt attempt, String targetId) {
        return args(attempt.tenantId(), attempt.projectId()).addValue("attempt", attempt.attemptId())
            .addValue("target", targetId);
    }
}
