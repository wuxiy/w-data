package tech.wdata.linkage;

import java.util.List;

/**
 * The lineage a task domain registers: one task reads some source tables and writes some target
 * tables. The asset package owns the rows and this contract; a task domain injects it without
 * importing the asset package, and nothing here is an HTTP entry.
 */
public interface LineageLinks {
    /**
     * Registers every (source, target) pair of the task as one edge, in the caller's transaction if
     * there is one. Registering the same pair for the same task again keeps one row and refreshes
     * the stored labels. The whole registration succeeds or fails together: an end whose datasource
     * is not enabled or no longer assigned to the recorded project fails it.
     */
    void register(LineageRegistration registration);
}
