package tech.wdata.quality;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/** Shapes of the quality domain; qData menus 2565 (数据质量任务), 2563 (质量任务日志) and 2322's quality use. */
public record QualityModels() {
    public record Id(String id) {}

    public record Page<T>(List<T> list, long total) {}

    /** One inspection object: a table of a datasource the caller can discover in the project. */
    public record ObjectInput(String name, String datasourceId, String tableName) {}

    public record ObjectRow(String id, String name, String datasourceId, String tableName) {}

    /**
     * One evaluation rule: a type from the registry, the checked columns, the filter fragment and
     * the type-specific form ({@code rule}), named by the user because the rule library is not in this batch.
     */
    public record EvaluateInput(String objectName, String name, String ruleCode, String ruleName, String ruleType,
        List<String> columns, Map<String, Object> rule, String whereClause, String ruleDescription) {}

    public record EvaluateRow(String id, String objectId, String objectName, String name, String ruleCode,
        String ruleName, String ruleType, List<String> columns, Map<String, Object> rule, String whereClause,
        String ruleDescription) {}

    /** The whole task as one save: objects and evaluates are replaced together. */
    public record TaskInput(String taskName, String catCode, String contactId, String description, Long assetId,
        String projectId, List<ObjectInput> objects, List<EvaluateInput> evaluates) {}

    public record Task(String id, String taskName, String catCode, String contactId, String description,
        String assetFlag, String assetId, String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    public record TaskQuery(String name, int page, int size) {}

    public record TaskDetail(Task task, List<ObjectRow> objects, List<EvaluateRow> evaluates) {}
}
