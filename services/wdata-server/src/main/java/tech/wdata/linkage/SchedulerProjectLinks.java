package tech.wdata.linkage;

import java.util.Collection;
import java.util.List;
import java.util.Map;

/** Scheduler-owned association rows of a project; the only way another package reaches them. */
public interface SchedulerProjectLinks {
    /** Joins the caller's transaction: a rollback of the caller discards the row as well. */
    void open(long tenantId, long projectId);

    int requestRecheck(long tenantId, long projectId);

    List<String> statuses(long tenantId, long projectId);

    Map<Long, String> statusesOf(long tenantId, Collection<Long> projectIds);
}
