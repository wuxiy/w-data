package tech.wdata.linkage;

/** The task carrying lineage edges; {@code type} keeps qData's values: 1 batch integration, 2 streaming, 3 data development, 4 job. */
public record LineageTask(String code, String name, String type) {}
