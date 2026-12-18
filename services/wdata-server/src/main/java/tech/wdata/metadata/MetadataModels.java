package tech.wdata.metadata;

import java.time.Instant;
import java.util.List;

/** Shapes of the metadata-collection domain; qData menu 2725 (采集任务) and 2726 (采集实例). */
public record MetadataModels() {
    public record Id(String id) {}

    /** The scope choices: a custom list of databases, or the whole datasource. */
    public record ScopeInput(String dbName, String schemaName) {}

    public record TaskInput(String name, String datasourceId, String collectionScope, List<ScopeInput> scopes,
        String leaderUserId, String description, String remark) {}

    public record TaskScope(long id, String dbName, String schemaName) {}

    public record Task(String id, String name, String datasourceId, String dbType, String leaderUserId,
        String collectionScope, List<TaskScope> scopes, String description, String remark,
        String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    public record TaskQuery(String name, int page, int size, String sort) {}

    public record Page<T>(List<T> list, long total) {}

    /** Instance status: 1 running, 2 failed, 9 succeeded, plus w-data's 3 interrupted. */
    public record Instance(String id, String taskId, String taskName, String collectionScope, String triggerBy,
        String projectId, int totalCount, Integer successCount, Integer failCount, String failCause,
        Integer addCount, Integer delCount, Integer updateCount, Instant startTime, Instant endTime,
        Integer durationSeconds, String status) {}

    public record InstanceQuery(String taskId, int page, int size) {}

    public record InstanceLog(String id, String instanceId, Instant time, String content) {}

    /** One database the collection recorded. */
    public record DbInfo(String id, String datasourceId, String dbType, String dbName, String schemaName,
        String status, int version) {}

    /** One database row behind the latest-metadata tree; the datasource name resolves on the frontend. */
    public record DbTree(String id, String datasourceId, String dbType, String dbName, String schemaName,
        String status, int version) {}

    public record TableQuery(String dbId, String name, String status, int page, int size, String sort) {}

    public record TableInput(String dbId, String tableName, String tableComment, String description, String remark) {}

    public record TableInfo(String id, String dbId, String datasourceId, String tableName, String tableComment,
        String dbName, String schemaName, String status, int version, Integer columnCount, String description,
        String remark, String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    public record ColumnInfo(String id, String tableId, String columnName, String columnComment, String columnType,
        Integer columnLength, Integer columnScale, String pkFlag, String nullableFlag, String dataElemId,
        String status, int version) {}

    public record TableLog(String id, String tableId, int version, String instanceId, String tableName,
        String tableComment, String updateType, String updateMsg, Instant createTime) {}

    public record ColumnLinkInput(String dataElemId) {}
}
