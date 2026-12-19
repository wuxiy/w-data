package tech.wdata.quality;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import tech.wdata.datasource.Selection;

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

    /** One execution of a task; the success flag keeps qData's 0 / 1 / 2 and adds w-data's 3 interrupted. */
    public record QualityLog(String id, String taskId, String taskName, String successFlag, Instant startTime,
        Instant endTime, Integer durationSeconds, Long problemData, String failCause, String triggerBy,
        String projectId) {}

    public record LogQuery(String taskId, int page, int size) {}

    /** One rule's check result of one execution, with the rule's form as it was checked. */
    public record EvaluateLog(String id, String evaluateId, String tableName, String columnName, String ruleCode,
        String ruleName, String ruleType, String ruleDescription, Map<String, Object> rule, long totalCount,
        long problemTotal, String successFlag, String failCause, Instant checkDate) {}

    public record QualityLogDetail(QualityLog log, List<EvaluateLog> evaluates) {}

    /** One problem row of a rule's check: the stored row data, and what a reader noted about it. */
    public record ProblemRow(String id, String ruleCode, Map<String, Object> rowData, String ignoredFlag,
        String remark) {}

    /** A page of problem rows with the columns' order, so the rows render in the table's order. */
    public record ProblemPage(List<ProblemRow> list, long total, List<String> columns) {}

    /** A reader's note on one problem row; a null field is left as it was. */
    public record RemarkInput(String remark, String ignoredFlag) {}

    /** The rows a spot check read: the failing rows or the passing ones of one rule. */
    public record SpotCheck(List<Selection.SelectionColumn> columns, List<List<String>> rows, boolean truncated) {}

    /** A quality task created for an asset, with its latest execution and that execution's results. */
    public record AssetResult(Task task, QualityLog latestLog, List<EvaluateLog> evaluates) {}
}
