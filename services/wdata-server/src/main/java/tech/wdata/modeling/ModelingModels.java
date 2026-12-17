package tech.wdata.modeling;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

/** Named request and response shapes of the modeling domain. */
public final class ModelingModels {
    private ModelingModels() {}

    public record LayerInput(
        @NotBlank @Size(max = 64) String name,
        @NotBlank @Size(max = 32) String engName,
        @NotBlank @Pattern(regexp = "[123]") String category,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String ownerUserId,
        @Size(max = 1024) String description,
        @Size(max = 1024) String remark) {}

    public record SpecificationInput(
        @NotBlank @Size(max = 32) String prefixName,
        @NotBlank @Size(max = 32) String businessEngName,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String ownerUserId,
        @NotBlank @Pattern(regexp = "[01]") String status,
        @Size(max = 1024) String description) {}

    public record StatusInput(@NotBlank @Pattern(regexp = "[01]") String validFlag) {}

    public record Specification(String id, String dataLayerId, String prefixName, String businessEngName,
        String ownerUserId, String status, String description) {}

    public record Layer(String id, String name, String engName, String category, String ownerUserId,
        String description, String validFlag, String remark, String createBy, Instant createTime,
        String updateBy, Instant updateTime, Specification specification) {}

    public record Id(String id) {}

    public record Page<T>(List<T> list, long total) {}

    public record LayerQuery(String name, String category, int page, int size, String sort) {}

    public record ThemeDomainInput(
        @NotBlank @Size(max = 64) String name,
        @NotBlank @Size(max = 32) String engName,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String parentId,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String dataLayerId,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String ownerUserId,
        @Size(max = 1024) String description,
        @Size(max = 1024) String remark) {}

    public record ThemeDomain(String id, String parentId, String code, String name, String engName,
        String dataLayerId, String dataLayerName, String ownerUserId, String description, String validFlag,
        String remark, String createBy, Instant createTime, String updateBy, Instant updateTime,
        List<ThemeDomain> children) {}

    public record LayerTreeGroup(String category, String label, List<LayerTreeItem> layers) {}

    public record LayerTreeItem(String id, String name, String engName, String validFlag) {}

    public record DataDomainInput(
        @NotBlank @Size(max = 64) String name,
        @NotBlank @Size(max = 32) String engName,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String ownerUserId,
        @Size(max = 1024) String description,
        @Size(max = 1024) String remark) {}

    public record DataDomain(String id, String name, String engName, String ownerUserId, String description,
        String validFlag, String remark, String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    public record DataDomainQuery(String name, String engName, int page, int size, String sort) {}

    public record CategoryInput(
        @NotBlank @Size(max = 64) @Pattern(regexp = "[A-Za-z0-9_-]{1,64}") String code,
        @NotBlank @Size(max = 64) String name,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String parentId,
        @Min(0) @Max(9999) Integer sortOrder,
        @Size(max = 1024) String description,
        @Size(max = 1024) String remark) {}

    public record Category(String id, String parentId, String code, String name, int sortOrder,
        String description, String validFlag, String remark, String createBy, Instant createTime,
        String updateBy, Instant updateTime, List<Category> children) {}

    public record BusinessCategoryInput(
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String parentId,
        @NotBlank @Size(max = 128) String name,
        @NotBlank @Size(max = 128) String engName,
        @NotNull @Size(max = 100) List<@Pattern(regexp = "[0-9]{1,19}") String> dataDomainIds,
        @Min(0) @Max(9999) Integer sortOrder,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String ownerUserId,
        @Size(max = 512) String description,
        @Size(max = 512) String remark) {}

    public record DataDomainRef(String id, String name, String engName) {}

    public record BusinessCategory(String id, String parentId, String code, String name, String engName,
        int sortOrder, String ownerUserId, String description, String validFlag, String remark,
        String createBy, Instant createTime, String updateBy, Instant updateTime,
        List<DataDomainRef> dataDomains, List<BusinessCategory> children) {}

    public record DataElementInput(
        @NotBlank @Size(max = 128) String name,
        @NotBlank @Size(max = 128) String engName,
        @NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{1,64}") String catCode,
        @NotNull @Pattern(regexp = "[12]") String type,
        @Size(max = 128) String columnType,
        /** Absent keeps the element enabled on create and unchanged on update. */
        @Pattern(regexp = "[01]") String status,
        /** Optional; a null owner is allowed on data elements. */
        @Pattern(regexp = "[0-9]{1,19}") String ownerUserId,
        @Size(max = 512) String description,
        @Size(max = 512) String remark,
        /** Optional; the registered standard the element follows. */
        @Pattern(regexp = "[0-9]{1,19}") String documentId) {}

    public record DataElement(String id, String name, String engName, String catCode, String categoryName,
        String type, String columnType, String status, String description, String documentId, String ownerUserId,
        String remark, String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    public record DataElementQuery(String name, String engName, String type, String catCode, String status,
        int page, int size, String sort) {}

    public record CodeInput(
        @NotBlank @Size(max = 32) String codeValue,
        @NotBlank @Size(max = 128) String codeName,
        @Size(max = 512) String remark) {}

    public record CodeRow(String id, String dataElementId, String codeValue, String codeName, String remark,
        String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    public record CodeMapInput(
        @NotBlank @Size(max = 32) String originalValue,
        @NotBlank @Size(max = 32) String codeValue,
        @Size(max = 512) String remark) {}

    public record CodeMap(String id, String dataElementId, String originalValue, String codeValue, String codeName,
        String remark, String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    /** A rule registered by code: qData's rule types are '1' audit and '2' cleansing, status '0' offline / '1' online. */
    public record RuleRelInput(
        @NotBlank @Pattern(regexp = "[12]") String type,
        @NotBlank @Size(max = 32) String ruleCode,
        @NotBlank @Size(max = 128) String ruleName,
        @NotBlank @Pattern(regexp = "[01]") String status,
        @Size(max = 32) String dimensionType,
        @Size(max = 512) String ruleDescription,
        @Size(max = 512) String errDescription,
        @Size(max = 512) String suggestion,
        @Size(max = 512) String whereClause,
        @Size(max = 32) String ruleType,
        @Size(max = 512) String remark) {}

    public record RuleRel(String id, String dataElementId, String type, String ruleCode, String ruleName,
        String status, String dimensionType, String ruleDescription, String errDescription, String suggestion,
        String whereClause, String ruleType, String remark, String createBy, Instant createTime,
        String updateBy, Instant updateTime) {}

    /** The project the discovery is checked in, plus the column to relate, as the picker found it. */
    public record AssetRelInput(
        @NotNull @Min(1) Long projectId,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String datasourceId,
        @NotBlank @Size(max = 63) String tableName,
        @NotBlank @Size(max = 63) String columnName,
        @Size(max = 512) String remark) {}

    public record AssetRel(String id, String dataElementId, String datasourceId, String datasourceName,
        String datasourceType, String tableName, String columnName, String columnType, String remark,
        String createBy, Instant createTime) {}

    public record StandardInput(
        @NotBlank @Size(max = 128) String code,
        @NotBlank @Size(max = 128) String name,
        @NotNull @Pattern(regexp = "[1234]") String type,
        @NotBlank @Pattern(regexp = "[123456]") String status,
        @Size(max = 64) @Pattern(regexp = "[A-Za-z0-9_-]{1,64}") String catCode,
        @Size(max = 128) String issuingAgency,
        @Size(max = 128) String version,
        @Pattern(regexp = "\\d{4}-\\d{2}-\\d{2}") String releaseDate,
        @Pattern(regexp = "\\d{4}-\\d{2}-\\d{2}") String implementationDate,
        @Pattern(regexp = "\\d{4}-\\d{2}-\\d{2}") String abolitionDate,
        @Size(max = 512) String fileUrl,
        @Size(max = 256) String fileName,
        @Size(max = 512) String description,
        @Size(max = 512) String remark) {}

    public record Standard(String id, String code, String name, String type, String status, String catCode,
        String categoryName, String issuingAgency, String version, String releaseDate, String implementationDate,
        String abolitionDate, String fileUrl, String fileName, String description, String remark,
        String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    public record StandardQuery(String code, String name, String type, String status, int page, int size,
        String sort) {}

    /** What a standard's detail shows about a data element that refers to it. */
    public record ElementRef(String id, String name, String engName, String type, String status) {}

    public record ModelInput(
        @NotBlank @Size(max = 256) @Pattern(regexp = "[A-Za-z_][A-Za-z0-9_$]{0,255}") String modelName,
        @NotBlank @Size(max = 2000) String modelComment,
        @NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{1,64}") String catCode,
        @NotNull @Pattern(regexp = "[1234]") String tableType,
        @NotBlank @Pattern(regexp = "[01]") String validFlag,
        @Size(max = 32) String contact,
        @Size(max = 32) String contactNumber,
        @Size(max = 512) String description,
        @Pattern(regexp = "[0-9]{1,19}") String documentId,
        @Size(max = 512) String remark,
        /** Placement: a non-application table takes layer, data domain and business category; an application table takes a theme domain. */
        @Pattern(regexp = "[0-9]{1,19}") String dataLayerId,
        @Pattern(regexp = "[0-9]{1,19}") String dataDomainId,
        @Pattern(regexp = "[0-9]{1,19}") String businessCategoryId,
        @Pattern(regexp = "[0-9]{1,19}") String themeDomainId) {}

    public record Model(String id, String modelName, String modelComment, String catCode, String categoryName,
        String status, String createType, String datasourceId, String contact, String contactNumber,
        String description, String validFlag, String documentId, String tableType, String dataLayerId,
        String dataLayerName, String dataDomainId, String dataDomainName, String businessCategoryId,
        String businessCategoryName, String businessCategoryCode, String themeDomainId, String themeDomainName,
        String themeDomainCode, String remark, String createBy, Instant createTime, String updateBy,
        Instant updateTime) {}

    public record ModelQuery(String keyword, String catCode, String tableType, String createType, String status,
        String validFlag, int page, int size, String sort) {}

    public record ModelColumnInput(
        @NotBlank @Size(max = 256) @Pattern(regexp = "[A-Za-z_][A-Za-z0-9_$]{0,255}") String engName,
        @Size(max = 2000) String cnName,
        @NotBlank @Size(max = 128) String columnType,
        @Min(0) Integer columnLength,
        @Min(0) Integer columnScale,
        @Size(max = 256) String defaultValue,
        @NotBlank @Pattern(regexp = "[01]") String pkFlag,
        @NotBlank @Pattern(regexp = "[01]") String requiredFlag,
        @Min(0) Integer sortOrder,
        @Pattern(regexp = "[0-9]{1,19}") String dataElemId,
        @NotBlank @Pattern(regexp = "[01]") String validFlag,
        @Size(max = 512) String remark) {}

    public record ModelColumn(String id, String modelId, String engName, String cnName, String columnType,
        Integer columnLength, Integer columnScale, String defaultValue, String pkFlag, String requiredFlag,
        Integer sortOrder, String dataElemId, String dataElementName, String validFlag, String remark,
        String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    /** What a business category's or a standard's detail shows about a model that refers to it. */
    public record ModelRef(String id, String modelName, String modelComment, String tableType, String status,
        String validFlag) {}

    /** Start one materialization: the model, the Doris datasource, and the project the caller acts in. */
    public record MaterializationInput(
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String modelId,
        @NotBlank @Pattern(regexp = "[0-9]{1,19}") String datasourceId,
        @NotNull @Min(1) Long projectId) {}

    /** Retry and recheck act in a project too; the datasource domain decides again inside it. */
    public record ProjectInput(@NotNull @Min(1) Long projectId) {}

    public record Materialization(String id, String modelId, String modelName, String modelAlias,
        String datasourceId, String datasourceName, String datasourceDatabase, String status, String message,
        String sqlCommand, String createBy, Instant createTime, String updateBy, Instant updateTime) {}

    /** What the dialog shows before starting: the target, the statement that will run, and whether the table is there. */
    public record MaterializationPreview(String database, String table, String ddl, boolean present) {}
}
