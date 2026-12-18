package tech.wdata.asset;

import java.time.Instant;
import java.util.List;

/** Shapes of the asset catalog (table assets only), qData menus 2329 (资产地图) and 2322 (字段). */
public record AssetModels() {
    public record Id(String id) {}

    /** One table the caller picked in the register dialog; names are shared form fields per batch. */
    public record RegisterItem(String tableName, String assetName, String tableComment) {}

    public record RegisterInput(String projectId, String datasourceId, String catCode, String tableType,
        String dataLayerId, String dataDomainId, String businessCategoryId, String themeDomainId,
        String description, List<RegisterItem> items) {}

    public record Asset(String id, String name, String catCode, String datasourceId, String datasourceName,
        String tableName, String tableComment, Long dataCount, Integer fieldCount, String status,
        String tableType, String dataLayerId, String dataDomainId, String businessCategoryId,
        String themeDomainId, String description, String createBy, Instant createTime, String updateBy,
        Instant updateTime) {}

    public record AssetQuery(String name, String status, String tableType, String catCode, int page, int size,
        String sort) {}

    public record AssetInput(String name, String catCode, String tableType, String dataLayerId, String dataDomainId,
        String businessCategoryId, String themeDomainId, String description) {}

    public record AssetColumn(String id, String assetId, String columnName, String columnComment, String columnType,
        Integer columnLength, Integer columnScale, String pkFlag, String nullableFlag, String dataElemId,
        String description) {}

    public record ColumnInput(String columnComment, String nullableFlag, String pkFlag, String dataElemId,
        String description) {}

    public record ProjectRef(String id, String projectId, String code) {}

    public record Page<T>(List<T> list, long total) {}

    /** A table as lineage labels it: never its node identity, which stays inside the storage. */
    public record LineageTable(String datasourceName, String datasourceType, String database, String schema,
        String table) {}

    /** qData's task types: 1 batch integration, 2 streaming, 3 data development, 4 job. */
    public record LineageTaskView(String code, String name, String type) {}

    /** One hop: the task that carries the edge and the table on its other end. */
    public record LineageHop(LineageTaskView task, LineageTable table) {}

    /** One hop upstream and one hop downstream of an asset's table. */
    public record Lineage(LineageTable table, List<LineageHop> upstream, List<LineageHop> downstream) {}
}
