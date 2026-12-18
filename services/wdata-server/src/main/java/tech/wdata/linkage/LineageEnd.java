package tech.wdata.linkage;

/** One end of a lineage edge: a table of a datasource, recorded against the project the run belongs to. */
public record LineageEnd(long datasourceId, long projectId, String table) {}
