package tech.wdata.asset;

import java.util.List;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.Selection;
import tech.wdata.datasource.SelectExecution;
import tech.wdata.datasource.SelectOutcome;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.security.IdentityClient.Principal;

import static tech.wdata.asset.AssetSupport.bad;
import static tech.wdata.asset.AssetSupport.conflict;
import static tech.wdata.asset.AssetSupport.escapeLike;
import static tech.wdata.asset.AssetSupport.notFound;

/**
 * The asset catalog for table assets (menu 2329): registration from discovered tables with one
 * project association per asset, the catalog list and the detail with its column snapshot.
 * Reading target data (row counts) goes through the datasource domain's read-only query entry.
 */
@Service
public class AssetService {
    private static final String LIST = "da:asset:list";
    private static final String QUERY = "da:asset:query";
    private static final String ADD = "da:asset:add";
    private static final String EDIT = "da:asset:edit";
    private static final String COLUMN_EDIT = "da:assetColumn:edit";
    private static final Map<String, String> SORTS = Map.of(
        "id,asc", " ORDER BY a.id ASC",
        "id,desc", " ORDER BY a.id DESC",
        "name,asc", " ORDER BY a.name ASC,a.id ASC",
        "name,desc", " ORDER BY a.name DESC,a.id DESC",
        "createTime,desc", " ORDER BY a.create_time DESC,a.id DESC");
    private static final RowMapper<AssetModels.Asset> ASSET = (rs, row) -> new AssetModels.Asset(
        rs.getString("id"), rs.getString("name"), rs.getString("cat_code"), rs.getString("datasource_id"),
        rs.getString("datasource_name"), rs.getString("table_name"), rs.getString("table_comment"),
        rs.getObject("data_count") == null ? null : rs.getLong("data_count"),
        rs.getObject("field_count") == null ? null : rs.getInt("field_count"), rs.getString("status"),
        rs.getString("table_type"), rs.getString("data_layer_id"), rs.getString("data_domain_id"),
        rs.getString("business_category_id"), rs.getString("theme_domain_id"), rs.getString("description"),
        rs.getString("create_by"), AssetSupport.of(rs, "create_time"), rs.getString("update_by"),
        AssetSupport.of(rs, "update_time"));
    private static final RowMapper<AssetModels.AssetColumn> COLUMN = (rs, row) -> new AssetModels.AssetColumn(
        rs.getString("id"), rs.getString("asset_id"), rs.getString("column_name"), rs.getString("column_comment"),
        rs.getString("column_type"), rs.getObject("column_length") == null ? null : rs.getInt("column_length"),
        rs.getObject("column_scale") == null ? null : rs.getInt("column_scale"), rs.getString("pk_flag"),
        rs.getString("nullable_flag"), rs.getString("data_elem_id"), rs.getString("description"));

    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final DatasourceService datasources;

    public AssetService(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions,
        DatasourceService datasources) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.datasources = datasources;
    }

    public AssetModels.Page<AssetModels.Asset> list(Principal principal, AssetModels.AssetQuery query) {
        principal.require(LIST);
        int page = Math.max(1, query.page());
        int size = Math.min(100, Math.max(1, query.size()));
        String orderBy = SORTS.get(query.sort() == null || query.sort().isBlank() ? "createTime,desc" : query.sort());
        if (orderBy == null) throw bad("分页或筛选条件无效");
        MapSqlParameterSource args = AssetSupport.args(principal)
            .addValue("limit", size).addValue("offset", (page - 1) * size);
        StringBuilder where = new StringBuilder(" WHERE a.tenant_id=:tenant AND a.del_flag='0'");
        if (query.name() != null && !query.name().isBlank()) {
            where.append(" AND a.name ILIKE :name ESCAPE '\\'");
            args.addValue("name", "%" + escapeLike(query.name().trim()) + "%");
        }
        if (query.status() != null && !query.status().isBlank()) {
            where.append(" AND a.status=:status");
            args.addValue("status", query.status());
        }
        if (query.tableType() != null && !query.tableType().isBlank()) {
            where.append(" AND a.table_type=:tableType");
            args.addValue("tableType", query.tableType());
        }
        if (query.catCode() != null && !query.catCode().isBlank()) {
            where.append(" AND a.cat_code=:catCode");
            args.addValue("catCode", query.catCode());
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM da_asset a" + where, args, Long.class);
        List<AssetModels.Asset> rows = jdbc.query("SELECT a.id, a.name, a.cat_code, a.datasource_id, "
            + "a.datasource_name, a.table_name, a.table_comment, a.data_count, a.field_count, a.status, "
            + "a.table_type, a.data_layer_id, a.data_domain_id, a.business_category_id, a.theme_domain_id, "
            + "a.description, a.create_by, a.create_time, a.update_by, a.update_time FROM da_asset a "
            + where + orderBy + " LIMIT :limit OFFSET :offset", args, ASSET);
        return new AssetModels.Page<>(rows, total == null ? 0 : total);
    }

    /** Batch registration: one asset and one column snapshot per discovered table, one project relation. */
    public List<AssetModels.Id> register(Principal principal, AssetModels.RegisterInput input) {
        principal.require(ADD);
        validateRegister(input);
        long projectId = AssetSupport.parseId(input.projectId());
        long datasourceId = AssetSupport.parseId(input.datasourceId());
        String schema = null;
        String sourceName = null;
        String sourceType = null;
        for (DatasourceService.Discoverable source : datasources.discoverable(principal, projectId)) {
            if (source.id() == datasourceId) {
                // Discovery only exposes the registered schema (PostgreSQL) or database (Doris).
                schema = source.database();
                sourceName = source.name();
                sourceType = source.type();
            }
        }
        if (schema == null) throw notFound();
        List<String> discoveredSchemas = datasources.schemas(principal, projectId, datasourceId);
        if (discoveredSchemas.size() == 1) schema = discoveredSchemas.get(0);
        final String sourceSchema = schema;
        final String resolvedName = sourceName;
        final String resolvedType = sourceType;
        List<AssetModels.Id> ids = new java.util.ArrayList<>();
        for (AssetModels.RegisterItem item : input.items()) {
            List<ColumnInfo> columns;
            try {
                columns = datasources.columns(principal, projectId, datasourceId, sourceSchema, item.tableName());
            } catch (ResponseStatusException ex) {
                throw ex;
            }
            Long dataCount = countRows(principal, projectId, datasourceId, resolvedType, sourceSchema, item.tableName());
            try {
                transactions.executeWithoutResult(status -> {
                    long id = jdbc.queryForObject("INSERT INTO da_asset (tenant_id,name,cat_code,datasource_id,"
                        + "datasource_name,datasource_type,table_name,table_comment,data_count,field_count,status,"
                        + "table_type,data_layer_id,data_domain_id,business_category_id,theme_domain_id,description,"
                        + "create_by,creator_id,update_by,updater_id) VALUES (:tenant,:name,:catCode,:ds::bigint,"
                        + ":dsName,:dsType,:table,:comment,:count,:fields,'2',:tableType,:layer::bigint,"
                        + ":domain::bigint,:category::bigint,:theme::bigint,:description,:actor,:user,:actor,:user) "
                        + "RETURNING id", AssetSupport.args(principal)
                        .addValue("name", assetName(item)).addValue("catCode", input.catCode())
                        .addValue("ds", datasourceId).addValue("dsName", resolvedName).addValue("dsType", resolvedType)
                        .addValue("table", item.tableName())
                        .addValue("comment", item.tableComment()).addValue("count", dataCount)
                        .addValue("fields", columns.size()).addValue("tableType", input.tableType())
                        .addValue("layer", input.dataLayerId()).addValue("domain", input.dataDomainId())
                        .addValue("category", input.businessCategoryId()).addValue("theme", input.themeDomainId())
                        .addValue("description", input.description()), Long.class);
                    for (ColumnInfo column : columns) {
                        jdbc.update("INSERT INTO da_asset_column (tenant_id,asset_id,column_name,column_comment,"
                            + "column_type,column_length,column_scale,pk_flag,nullable_flag,default_value,"
                            + "create_by,creator_id,update_by,updater_id) VALUES (:tenant,:asset,:name,:comment,"
                            + ":type,:length,:scale,:pk,:nullable,:default,:actor,:user,:actor,:user)",
                            AssetSupport.args(principal).addValue("asset", id).addValue("name", column.name())
                                .addValue("comment", column.remarks()).addValue("type", column.type())
                                .addValue("length", column.size()).addValue("scale", column.scale())
                                .addValue("pk", column.primaryKey() != null && column.primaryKey() ? "1" : "0")
                                .addValue("nullable", column.nullable() ? "1" : "0")
                                .addValue("default", column.defaultValue()));
                    }
                    jdbc.update("INSERT INTO da_asset_project_rel (tenant_id,asset_id,project_id,valid_flag,"
                        + "create_by,creator_id,update_by,updater_id) VALUES (:tenant,:asset,:project,'1',"
                        + ":actor,:user,:actor,:user)", AssetSupport.args(principal).addValue("asset", id)
                        .addValue("project", projectId));
                    ids.add(new AssetModels.Id(Long.toString(id)));
                });
            } catch (DataIntegrityViolationException ex) {
                throw conflict("该数据源下已存在同名表的资产");
            }
        }
        return ids;
    }

    /** One row count through the read-only query entry; any refusal or unknown end leaves it empty. */
    private Long countRows(Principal principal, long projectId, long datasourceId, String type, String schema,
        String table) {
        String quoted = "PostgreSQL".equals(type)
            ? "\"" + table.replace("\"", "\"\"") + "\""
            : "`" + table.replace("`", "``") + "`";
        String statement = "SELECT COUNT(*) AS wdata_rows FROM " + quoted;
        try {
            var execution = datasources.select(principal, projectId, datasourceId, statement, 1);
            if (execution.outcome() != tech.wdata.datasource.SelectOutcome.COMPLETED
                || execution.selection().rows().isEmpty()) {
                return null;
            }
            return Long.parseLong(execution.selection().rows().get(0).get(0));
        } catch (ResponseStatusException | NumberFormatException ex) {
            return null;
        }
    }

    private static String assetName(AssetModels.RegisterItem item) {
        return item.assetName() == null || item.assetName().isBlank() ? item.tableName() : item.assetName().trim();
    }

    public AssetModels.Asset get(Principal principal, long id) {
        principal.require(QUERY);
        try {
            return jdbc.queryForObject("SELECT a.id, a.name, a.cat_code, a.datasource_id, a.datasource_name, "
                + "a.table_name, a.table_comment, a.data_count, a.field_count, a.status, a.table_type, "
                + "a.data_layer_id, a.data_domain_id, a.business_category_id, a.theme_domain_id, a.description, "
                + "a.create_by, a.create_time, a.update_by, a.update_time FROM da_asset a "
                + "WHERE a.tenant_id=:tenant AND a.id=:id AND a.del_flag='0'",
                AssetSupport.args(principal).addValue("id", id), ASSET);
        } catch (org.springframework.dao.EmptyResultDataAccessException ex) {
            throw notFound();
        }
    }

    public List<AssetModels.AssetColumn> columns(Principal principal, long assetId) {
        principal.require(QUERY);
        asset(principal, assetId);
        return jdbc.query("SELECT id, asset_id, column_name, column_comment, column_type, column_length, "
            + "column_scale, pk_flag, nullable_flag, data_elem_id, description FROM da_asset_column "
            + "WHERE tenant_id=:tenant AND asset_id=:asset AND del_flag='0' ORDER BY id",
            AssetSupport.args(principal).addValue("asset", assetId), COLUMN);
    }

    /** Editing the asset's own fields (名称、类目、分层、分域、业务分类、主题域、表类型、描述). */
    public void update(Principal principal, long id, AssetModels.AssetInput input) {
        principal.require(EDIT);
        validateInput(input);
        asset(principal, id);
        jdbc.update("UPDATE da_asset SET name=:name, cat_code=:catCode, table_type=:tableType, "
            + "data_layer_id=:layer::bigint, data_domain_id=:domain::bigint, business_category_id=:category::bigint, "
            + "theme_domain_id=:theme::bigint, description=:description, update_by=:actor, updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP, version_no=version_no+1 WHERE tenant_id=:tenant AND id=:id "
            + "AND del_flag='0'", AssetSupport.args(principal).addValue("id", id).addValue("name", input.name().trim())
            .addValue("catCode", input.catCode()).addValue("tableType", input.tableType())
            .addValue("layer", input.dataLayerId()).addValue("domain", input.dataDomainId())
            .addValue("category", input.businessCategoryId()).addValue("theme", input.themeDomainId())
            .addValue("description", input.description()));
    }

    /** Editing a column snapshot (中文名、是否必填、主键、关联数据元、描述). */
    public void updateColumn(Principal principal, long columnId, AssetModels.ColumnInput input) {
        principal.require(COLUMN_EDIT);
        if (input == null || (input.columnComment() != null && input.columnComment().length() > 2000)
            || (input.description() != null && input.description().length() > 512)
            || (input.nullableFlag() != null && !List.of("0", "1").contains(input.nullableFlag()))
            || (input.pkFlag() != null && !List.of("0", "1").contains(input.pkFlag()))) {
            throw bad("表单字段无效，请检查后重试");
        }
        Long assetId = jdbc.queryForObject("SELECT asset_id FROM da_asset_column WHERE tenant_id=:tenant "
            + "AND id=:id AND del_flag='0'", AssetSupport.args(principal).addValue("id", columnId), Long.class);
        asset(principal, assetId);
        jdbc.update("UPDATE da_asset_column SET column_comment=:comment, nullable_flag=:nullable, pk_flag=:pk, "
            + "data_elem_id=:elem::bigint, description=:description, update_by=:actor, updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id", AssetSupport.args(principal)
            .addValue("id", columnId).addValue("comment", input.columnComment())
            .addValue("nullable", input.nullableFlag()).addValue("pk", input.pkFlag())
            .addValue("elem", input.dataElemId()).addValue("description", input.description()));
    }

    /** The preview payload of the read-only query entry, shaped for the detail drawer's tab. */
    public record Preview(List<Selection.SelectionColumn> columns, List<List<String>> rows, boolean truncated) {}

    /** The asset's own table, first 100 rows, via the read-only query entry. */
    public Preview preview(Principal principal, long id, long projectId) {
        AssetModels.Asset asset = get(principal, id);
        long datasourceId = Long.parseLong(asset.datasourceId());
        List<String> schemas = datasources.schemas(principal, projectId, datasourceId);
        if (schemas.size() != 1) throw notFound();
        String schema = schemas.get(0);
        String quoted = "PostgreSQL".equals(datasourceType(principal, id))
            ? '"' + asset.tableName().replace("\"", "\"\"") + '"'
            : '`' + asset.tableName().replace("`", "``") + '`';
        SelectExecution execution = datasources.select(principal, projectId, datasourceId,
            "SELECT * FROM " + quoted, 100);
        if (execution.outcome() != SelectOutcome.COMPLETED || execution.selection() == null) {
            throw bad("数据预览失败：" + execution.reason());
        }
        Selection selection = execution.selection();
        return new Preview(selection.columns(), selection.rows(), selection.truncated());
    }

    /** The data query page: the caller's one read-only statement against a project datasource. */
    public SelectExecution query(Principal principal, long projectId, long datasourceId, String statement,
        int maxRows) {
        principal.require("da:dataQuery:list");
        return datasources.select(principal, projectId, datasourceId, statement, maxRows);
    }

    private String datasourceType(Principal principal, long id) {
        return jdbc.queryForObject("SELECT datasource_type FROM da_asset WHERE tenant_id=:tenant AND id=:id "
            + "AND del_flag='0'", AssetSupport.args(principal).addValue("id", id), String.class);
    }

    /** Whether an undeleted asset of the tenant exists; for a domain that has already authorized its own write. */
    public boolean exists(long tenantId, long id) {
        Long count = jdbc.queryForObject("SELECT count(*) FROM da_asset WHERE tenant_id=:tenant AND id=:id "
            + "AND del_flag='0'", AssetSupport.args(tenantId).addValue("id", id), Long.class);
        return count != null && count > 0;
    }

    private void asset(Principal principal, long id) {
        Long count = jdbc.queryForObject("SELECT count(*) FROM da_asset WHERE tenant_id=:tenant AND id=:id "
            + "AND del_flag='0'", AssetSupport.args(principal).addValue("id", id), Long.class);
        if (count == null || count == 0) throw notFound();
    }

    private static void validateRegister(AssetModels.RegisterInput input) {
        if (input == null || input.projectId() == null || input.datasourceId() == null || input.items() == null
            || input.items().isEmpty() || input.items().size() > 100
            || input.items().stream().anyMatch(item -> item == null || item.tableName() == null
                || item.tableName().isBlank() || item.tableName().length() > 256
                || (item.assetName() != null && item.assetName().length() > 256))
            || (input.description() != null && input.description().length() > 512)
            || (input.catCode() != null && input.catCode().length() > 256)
            || (input.tableType() != null && !List.of("1", "2", "3", "4").contains(input.tableType()))) {
            throw bad("表单字段无效，请检查后重试");
        }
    }

    private static void validateInput(AssetModels.AssetInput input) {
        if (input == null || input.name() == null || input.name().isBlank() || input.name().trim().length() > 256
            || (input.catCode() != null && input.catCode().length() > 256)
            || (input.tableType() != null && !List.of("1", "2", "3", "4").contains(input.tableType()))
            || (input.description() != null && input.description().length() > 512)) {
            throw bad("表单字段无效，请检查后重试");
        }
    }
}
