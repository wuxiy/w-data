package tech.wdata.scheduler;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.linkage.ProjectLinkTargets;
import tech.wdata.linkage.ProjectLinkTargets.Held;
import tech.wdata.scheduler.SchedulerProjectGateway.RemoteProject;

/** Owns the durable boundary around remote project creation and reconciliation. */
@Component
@ConditionalOnProperty(name = "wdata.scheduler.enabled", havingValue = "true")
public class SchedulerProjectSynchronizer {
    private static final Logger LOG = LoggerFactory.getLogger(SchedulerProjectSynchronizer.class);
    private final JdbcSchedulerProjectLinks links;
    private final ProjectLinkTargets targets;
    private final TransactionTemplate transactions;
    private final SchedulerProjectGateway gateway;

    public SchedulerProjectSynchronizer(JdbcSchedulerProjectLinks links, ProjectLinkTargets targets,
        TransactionTemplate transactions, SchedulerProjectGateway gateway) {
        this.links = links;
        this.targets = targets;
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
            // Lock order stays project row first, association row second; one claim per round at most.
            for (Attempt candidate : links.pending()) {
                if (targets.tryLockActiveCode(candidate.tenantId(), candidate.projectId()).isEmpty()) continue;
                if (links.markUnknown(candidate, gateway.targetId()) == 1) return candidate;
            }
            return null;
        });
    }

    private Attempt claimUnknown() {
        return transactions.execute(tx -> {
            for (Attempt candidate : links.unknown(gateway.targetId())) {
                if (!targets.isActive(candidate.tenantId(), candidate.projectId())) continue;
                if (links.touch(candidate, gateway.targetId())) return candidate;
            }
            return null;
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
                Optional<Held> held = targets.lockActiveCode(attempt.tenantId(), attempt.projectId());
                if (held.isEmpty()) return;
                String current = held.get().code();
                if (current != null && !current.equals(remoteCode)) {
                    reason(attempt, "FAILED", "LOCAL_CODE_CONFLICT");
                    return;
                }
                if (links.link(attempt, remoteCode, gateway.targetId()) == 1) {
                    targets.assignCode(attempt.tenantId(), attempt.projectId(), remoteCode);
                }
            });
        } catch (DataIntegrityViolationException ex) {
            reason(attempt, "FAILED", "REMOTE_CODE_CONFLICT");
        }
    }

    private void reason(Attempt attempt, String status, String reason) {
        links.reason(attempt, status, reason, gateway.targetId());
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
}
