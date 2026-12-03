package tech.wdata.scheduler;

import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.scheduler.SchedulerProjectGateway.RemoteProject;

/** Owns the durable boundary around remote project creation and reconciliation. */
@Component
@ConditionalOnProperty(name = "wdata.scheduler.enabled", havingValue = "true")
public class SchedulerProjectSynchronizer {
    private static final Logger LOG = LoggerFactory.getLogger(SchedulerProjectSynchronizer.class);
    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final SchedulerProjectGateway gateway;

    public SchedulerProjectSynchronizer(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions,
        SchedulerProjectGateway gateway) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.gateway = gateway;
    }

    record Attempt(long tenantId, long projectId, UUID remoteKey, UUID attemptId) {
        String name() { return "wd-" + remoteKey.toString().replace("-", ""); }
        String marker() { return "wdata-project:" + remoteKey; }
    }

    @Scheduled(fixedDelayString = "${wdata.scheduler.poll-ms:15000}",
        initialDelayString = "${wdata.scheduler.initial-delay-ms:1000}")
    public void runOnce() {
        try {
            // A failed preflight leaves unattempted projects PENDING.
            gateway.checkAvailable();
        } catch (RuntimeException ex) {
            LOG.warn("DolphinScheduler project API is unavailable; synchronization will wait");
            return;
        }
        Attempt pending = claimPending();
        if (pending != null) create(pending);
        for (int i = 0; i < 10; i++) {
            Attempt unknown = claimUnknown();
            if (unknown == null) break;
            reconcile(unknown);
        }
    }

    Attempt claimPending() {
        return transactions.execute(tx -> {
            List<Attempt> rows = jdbc.query("SELECT p.tenant_id,p.id,b.remote_key FROM att_project p "
                + "JOIN wdata_scheduler_project b ON b.tenant_id=p.tenant_id AND b.project_id=p.id "
                + "WHERE p.del_flag='0' AND b.status='PENDING' ORDER BY b.created_at,p.id "
                + "LIMIT 1 FOR UPDATE OF p SKIP LOCKED", new MapSqlParameterSource(),
                (rs, n) -> new Attempt(rs.getLong("tenant_id"), rs.getLong("id"),
                    rs.getObject("remote_key", UUID.class), UUID.randomUUID()));
            if (rows.isEmpty()) return null;
            Attempt attempt = rows.get(0);
            int changed = jdbc.update("UPDATE wdata_scheduler_project SET status='UNKNOWN',"
                + "target_id=:target,attempt_id=:attempt,attempted_at=CURRENT_TIMESTAMP,"
                + "updated_at=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND project_id=:project "
                + "AND status='PENDING'", parameters(attempt));
            return changed == 1 ? attempt : null;
        });
    }

    private Attempt claimUnknown() {
        return transactions.execute(tx -> {
            List<Attempt> rows = jdbc.query("SELECT b.tenant_id,b.project_id,b.remote_key,b.attempt_id "
                + "FROM wdata_scheduler_project b JOIN att_project p ON p.tenant_id=b.tenant_id "
                + "AND p.id=b.project_id WHERE b.status='UNKNOWN' AND b.target_id=:target "
                + "AND p.del_flag='0' AND (b.checked_at IS NULL OR b.checked_at < "
                + "CURRENT_TIMESTAMP - INTERVAL '30 seconds') ORDER BY b.checked_at NULLS FIRST,b.created_at "
                + "LIMIT 1 FOR UPDATE OF b SKIP LOCKED", new MapSqlParameterSource("target", gateway.targetId()),
                (rs, n) -> new Attempt(rs.getLong("tenant_id"), rs.getLong("project_id"),
                    rs.getObject("remote_key", UUID.class), rs.getObject("attempt_id", UUID.class)));
            if (rows.isEmpty()) return null;
            Attempt attempt = rows.get(0);
            jdbc.update("UPDATE wdata_scheduler_project SET checked_at=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND project_id=:project AND status='UNKNOWN' "
                + "AND target_id=:target AND attempt_id=:attempt", parameters(attempt));
            return attempt;
        });
    }

    void create(Attempt attempt) {
        try {
            RemoteProject created = gateway.create(attempt.name(), attempt.marker());
            if (!matches(attempt, created)) {
                reason(attempt, "UNKNOWN", "CREATE_RESPONSE_UNCONFIRMED");
                return;
            }
            RemoteProject confirmed = gateway.get(created.code());
            if (matches(attempt, confirmed) && created.code().equals(confirmed.code())) {
                link(attempt, confirmed.code());
            } else {
                reason(attempt, "UNKNOWN", "CODE_LOOKUP_MISMATCH");
            }
        } catch (RuntimeException ex) {
            // No remote exception or HTTP status proves that a request had no side effect.
            reason(attempt, "UNKNOWN", "CREATE_UNCERTAIN");
        }
    }

    void reconcile(Attempt attempt) {
        try {
            List<RemoteProject> matches = gateway.find(attempt.name());
            if (matches.isEmpty()) {
                reason(attempt, "UNKNOWN", "NOT_FOUND");
                return;
            }
            if (matches.size() != 1 || !matches(attempt, matches.get(0))) {
                reason(attempt, "FAILED", "NAME_OR_MARKER_CONFLICT");
                return;
            }
            RemoteProject selected = matches.get(0);
            RemoteProject confirmed = gateway.get(selected.code());
            if (matches(attempt, confirmed) && selected.code().equals(confirmed.code())) {
                link(attempt, confirmed.code());
            } else {
                reason(attempt, "UNKNOWN", "CODE_LOOKUP_MISMATCH");
            }
        } catch (RuntimeException ex) {
            reason(attempt, "UNKNOWN", "QUERY_UNAVAILABLE");
        }
    }

    private void link(Attempt attempt, String remoteCode) {
        try {
            transactions.executeWithoutResult(tx -> {
                List<String> codes = jdbc.query("SELECT code FROM att_project WHERE tenant_id=:tenant "
                    + "AND id=:project AND del_flag='0' FOR UPDATE", parameters(attempt),
                    (rs, n) -> rs.getString("code"));
                if (codes.isEmpty()) return;
                String current = codes.get(0);
                if (current != null && !current.equals(remoteCode)) {
                    reason(attempt, "FAILED", "LOCAL_CODE_CONFLICT");
                    return;
                }
                int changed = jdbc.update("UPDATE wdata_scheduler_project SET status='LINKED',remote_code=:code,"
                    + "reason=NULL,checked_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP "
                    + "WHERE tenant_id=:tenant AND project_id=:project AND status='UNKNOWN' "
                    + "AND target_id=:target AND attempt_id=:attempt",
                    parameters(attempt).addValue("code", Long.parseLong(remoteCode)));
                if (changed == 1) {
                    jdbc.update("UPDATE att_project SET code=:code WHERE tenant_id=:tenant AND id=:project "
                        + "AND del_flag='0'", parameters(attempt).addValue("code", remoteCode));
                }
            });
        } catch (DataIntegrityViolationException ex) {
            reason(attempt, "FAILED", "REMOTE_CODE_CONFLICT");
        }
    }

    private void reason(Attempt attempt, String status, String reason) {
        jdbc.update("UPDATE wdata_scheduler_project SET status=:status,reason=:reason,"
            + "checked_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=:tenant "
            + "AND project_id=:project AND status='UNKNOWN' AND target_id=:target AND attempt_id=:attempt",
            parameters(attempt).addValue("status", status).addValue("reason", reason));
    }

    private boolean matches(Attempt attempt, RemoteProject remote) {
        if (remote == null || !attempt.name().equals(remote.name())
            || !attempt.marker().equals(remote.description())) return false;
        try {
            return Long.parseLong(remote.code()) > 0;
        } catch (NumberFormatException | NullPointerException ex) {
            return false;
        }
    }

    private MapSqlParameterSource parameters(Attempt attempt) {
        return new MapSqlParameterSource("tenant", attempt.tenantId()).addValue("project", attempt.projectId())
            .addValue("attempt", attempt.attemptId()).addValue("target", gateway.targetId());
    }
}
