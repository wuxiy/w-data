package tech.wdata.linkage;

import java.util.Optional;

/** Project-side lookups, row locks and the code write-back the scheduler needs. */
public interface ProjectLinkTargets {
    /** A project row held under lock; {@code code} stays null until a remote code is confirmed. */
    record Held(String code) {}

    /** Row missing, deleted or locked elsewhere yields empty; otherwise the project row stays locked. */
    Optional<Held> tryLockActiveCode(long tenantId, long projectId);

    boolean isActive(long tenantId, long projectId);

    /** Waits for the row lock; a missing or deleted project yields empty. */
    Optional<Held> lockActiveCode(long tenantId, long projectId);

    void assignCode(long tenantId, long projectId, String remoteCode);
}
