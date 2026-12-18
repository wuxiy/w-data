package tech.wdata.linkage;

import java.util.List;

/** What one task domain run registers: the task, the tables it reads and the tables it writes. */
public record LineageRegistration(long tenantId, LineageTask task, List<LineageEnd> sources,
    List<LineageEnd> targets) {}
