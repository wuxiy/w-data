package tech.wdata.metadata;

import java.util.List;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.metadata.MetadataModels.Page;
import tech.wdata.security.IdentityClient.Principal;

import static tech.wdata.metadata.MetadataSupport.args;
import static tech.wdata.metadata.MetadataSupport.bad;
import static tech.wdata.metadata.MetadataSupport.conflict;
import static tech.wdata.metadata.MetadataSupport.escapeLike;
import static tech.wdata.metadata.MetadataSupport.notFound;

/**
 * Structured metadata for the latest-metadata page (menu 2727), the released-metadata page (2728)
 * and the table detail: the {@code mc_table} / {@code mc_column} rows the collection compare and
 * manual registration both write. Publishing (定版) only flips the row's status.
 */
@Service
public class StructuredMetadataService {
    private static final String LIST = "mc:metadata:table:list";
    private static final String QUERY = "mc:metadata:table:query";
    private static final String ADD = "mc:metadata:table:add";
    private static final String EDIT = "mc:metadata:table:edit";
    private static final String DETAIL = "mc:metadata:table:detail";
    private static final String RELEASED_LIST = "md:released:structured:table:list";
    private static final String RELEASED_DETAIL = "md:released:structured:table:detail";
    private static final Map<String, String> SORTS = Map.of(
        "id,asc", " ORDER BY t.id ASC",
        "id,desc", " ORDER BY t.id DESC",
        "tableName,asc", " ORDER BY t.table_name ASC,t.id ASC",
        "tableName,desc", " ORDER BY t.table_name DESC,t.id DESC",
        "updateTime,desc", " ORDER BY t.update_time DESC,t.id DESC");
    private static final RowMapper<MetadataModels.TableInfo> TABLE = (rs, row) ->
        new MetadataModels.TableInfo(rs.getString("id"), rs.getString("db_id"), rs.getString("datasource_id"),
            rs.getString("table_name"), rs.getString("table_comment"), rs.getString("db_name"),
            rs.getString("schema_name"), rs.getString("status"), rs.getInt("version"),
            rs.getObject("column_count") == null ? null : rs.getInt("column_count"),
            rs.getString("description"), rs.getString("remark"), rs.getString("create_by"),
            MetadataSupport.of(rs, "create_time"), rs.getString("update_by"), MetadataSupport.of(rs, "update_time"));
    private static final RowMapper<MetadataModels.ColumnInfo> COLUMN = (rs, row) ->
        new MetadataModels.ColumnInfo(rs.getString("id"), rs.getString("table_id"), rs.getString("column_name"),
            rs.getString("column_comment"), rs.getString("column_type"),
            rs.getObject("column_length") == null ? null : rs.getInt("column_length"),
            rs.getObject("column_scale") == null ? null : rs.getInt("column_scale"),
            rs.getString("pk_flag"), rs.getString("nullable_flag"), rs.getString("data_elem_id"),
            rs.getString("status"), rs.getInt("version"));
    private static final RowMapper<MetadataModels.TableLog> TABLE_LOG = (rs, row) ->
        new MetadataModels.TableLog(rs.getString("id"), rs.getString("table_id"), rs.getInt("version"),
            rs.getString("instance_id"), rs.getString("table_name"), rs.getString("table_comment"),
            rs.getString("update_type"), rs.getString("update_msg"), MetadataSupport.of(rs, "create_time"));

    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;

    public StructuredMetadataService(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions) {
        this.jdbc = jdbc;
        this.transactions = transactions;
    }

    /** The database rows behind the page's tree; names resolve on the frontend via discovery. */
    public List<MetadataModels.DbTree> dbs(Principal principal) {
        principal.require(LIST);
        return jdbc.query("SELECT d.id, d.datasource_id, d.db_type, d.db_name, d.schema_name, d.status, "
            + "d.version FROM mc_db d WHERE d.tenant_id=:tenant AND d.del_flag='0' ORDER BY d.db_name, d.schema_name",
            args(principal), (rs, row) -> new MetadataModels.DbTree(rs.getString("id"), rs.getString("datasource_id"),
                rs.getString("db_type"), rs.getString("db_name"), rs.getString("schema_name"), rs.getString("status"),
                rs.getInt("version")));
    }

    public Page<MetadataModels.TableInfo> tables(Principal principal, MetadataModels.TableQuery query,
        boolean releasedOnly) {
        principal.require(releasedOnly ? RELEASED_LIST : LIST);
        int page = Math.max(1, query.page());
        int size = Math.min(100, Math.max(1, query.size()));
        String orderBy = SORTS.getOrDefault(query.sort() == null || query.sort().isBlank()
            ? (releasedOnly ? "tableName,asc" : "updateTime,desc") : query.sort(),
            releasedOnly ? " ORDER BY t.table_name ASC,t.id ASC" : " ORDER BY t.update_time DESC,t.id ASC");
        MapSqlParameterSource args = args(principal).addValue("limit", size).addValue("offset", (page - 1) * size);
        StringBuilder where = new StringBuilder(" WHERE t.tenant_id=:tenant AND t.del_flag='0'");
        if (releasedOnly) where.append(" AND t.status='1'");
        if (query.dbId() != null && !query.dbId().isBlank()) {
            where.append(" AND t.db_id=:db");
            args.addValue("db", MetadataSupport.parseId(query.dbId()));
        }
        if (query.name() != null && !query.name().isBlank()) {
            where.append(" AND t.table_name ILIKE :name ESCAPE '\\'");
            args.addValue("name", "%" + escapeLike(query.name().trim()) + "%");
        }
        if (!releasedOnly && query.status() != null && !query.status().isBlank()) {
            where.append(" AND t.status=:status");
            args.addValue("status", query.status());
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM mc_table t" + where, args, Long.class);
        List<MetadataModels.TableInfo> rows = jdbc.query("SELECT t.* FROM mc_table t" + where + orderBy
            + " LIMIT :limit OFFSET :offset", args, TABLE);
        return new Page<>(rows, total == null ? 0 : total);
    }

    public MetadataModels.TableInfo table(Principal principal, long id, boolean releasedOnly) {
        principal.require(releasedOnly ? RELEASED_DETAIL : DETAIL);
        MetadataModels.TableInfo table = tableRow(principal, id);
        if (releasedOnly && !"1".equals(table.status())) throw notFound();
        return table;
    }

    public List<MetadataModels.ColumnInfo> columns(Principal principal, long tableId, boolean releasedOnly) {
        principal.require(releasedOnly ? RELEASED_DETAIL : QUERY);
        tableRow(principal, tableId);
        return jdbc.query("SELECT id, table_id, column_name, column_comment, column_type, column_length, "
            + "column_scale, pk_flag, nullable_flag, data_elem_id, status, version FROM mc_column "
            + "WHERE tenant_id=:tenant AND table_id=:table AND del_flag='0' ORDER BY id",
            args(principal).addValue("table", tableId), COLUMN);
    }

    /** Manual registration (处理 drawer): writes the same rows a collection run writes, without an instance. */
    public MetadataModels.Id register(Principal principal, MetadataModels.TableInput input) {
        principal.require(ADD);
        validate(input);
        MetadataModels.DbTree db = dbRow(principal, MetadataSupport.parseId(input.dbId()));
        try {
            return transactions.execute(status -> {
                long id = jdbc.queryForObject("INSERT INTO mc_table (tenant_id,db_id,datasource_id,table_name,"
                    + "table_comment,db_name,schema_name,column_count,description,remark,create_by,creator_id,"
                    + "update_by,updater_id) VALUES (:tenant,:db::bigint,:ds::bigint,:name,:comment,:dbname,:schema,"
                    + "0,:description,:remark,:actor,:user,:actor,:user) RETURNING id", args(principal)
                    .addValue("db", db.id()).addValue("ds", db.datasourceId()).addValue("name", input.tableName())
                    .addValue("comment", input.tableComment()).addValue("dbname", db.dbName())
                    .addValue("schema", db.schemaName()).addValue("description", input.description())
                    .addValue("remark", input.remark()), Long.class);
                logTable(principal.tenantId(), id, 1, input.tableName(), input.tableComment(), db.dbName(),
                    db.schemaName(), "新增", "手工登记");
                return new MetadataModels.Id(Long.toString(id));
            });
        } catch (DataIntegrityViolationException ex) {
            throw conflict("该库下已存在同名表");
        }
    }

    /** Manual edit of an unpublished table; published rows are not editable (定版不可编辑). */
    public void update(Principal principal, long id, MetadataModels.TableInput input) {
        principal.require(EDIT);
        validate(input);
        MetadataModels.TableInfo table = tableRow(principal, id);
        MetadataModels.DbTree db = dbRow(principal, Long.parseLong(table.dbId()));
        if ("1".equals(table.status())) throw conflict("已定版的表不可编辑");
        try {
            transactions.executeWithoutResult(status -> {
                jdbc.update("UPDATE mc_table SET table_name=:name, table_comment=:comment, db_id=:db::bigint, "
                    + "datasource_id=:ds::bigint, db_name=:dbname, schema_name=:schema, description=:description, "
                    + "remark=:remark, update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP, "
                    + "version=version+1 WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", args(principal)
                    .addValue("id", id).addValue("name", input.tableName()).addValue("comment", input.tableComment())
                    .addValue("db", db.id()).addValue("ds", db.datasourceId()).addValue("dbname", db.dbName())
                    .addValue("schema", db.schemaName()).addValue("description", input.description())
                    .addValue("remark", input.remark()));
                logTable(principal.tenantId(), id, table.version() + 1, input.tableName(), input.tableComment(),
                    db.dbName(), db.schemaName(), "变更", "手工修改");
            });
        } catch (DataIntegrityViolationException ex) {
            throw conflict("该库下已存在同名表");
        }
    }

    /** 定版 or 取消定版: a status flip on the row, no log row of its own. */
    public void changeStatus(Principal principal, long id, String status) {
        principal.require(EDIT);
        if (!"0".equals(status) && !"1".equals(status)) throw bad("表单字段无效，请检查后重试");
        tableRow(principal, id);
        jdbc.update("UPDATE mc_table SET status=:status, update_by=:actor, updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id",
            args(principal).addValue("id", id).addValue("status", status));
    }

    /** The 治理信息 association: which data element a column follows, stored by id. */
    public void linkColumn(Principal principal, long columnId, String dataElemId) {
        principal.require(EDIT);
        Map<String, Object> row = columnRow(principal, columnId);
        if ("1".equals(String.valueOf(row.get("table_status")))) throw conflict("已定版的表不可编辑");
        jdbc.update("UPDATE mc_column SET data_elem_id=:elem, update_by=:actor, updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id", args(principal)
            .addValue("id", columnId)
            .addValue("elem", dataElemId == null || dataElemId.isBlank() ? null : MetadataSupport.parseId(dataElemId)));
    }

    public List<MetadataModels.TableLog> versions(Principal principal, long tableId, boolean releasedOnly) {
        principal.require(releasedOnly ? RELEASED_DETAIL : QUERY);
        tableRow(principal, tableId);
        return jdbc.query("SELECT id, table_id, version, instance_id, table_name, table_comment, update_type, "
            + "update_msg, create_time FROM mc_table_log WHERE tenant_id=:tenant AND table_id=:table "
            + "ORDER BY version DESC, id DESC", args(principal).addValue("table", tableId), TABLE_LOG);
    }

    private MetadataModels.TableInfo tableRow(Principal principal, long id) {
        try {
            return jdbc.queryForObject("SELECT id, db_id, datasource_id, table_name, table_comment, db_name, "
                + "schema_name, status, version, column_count, description, remark, create_by, create_time, "
                + "update_by, update_time FROM mc_table WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                args(principal).addValue("id", id), TABLE);
        } catch (org.springframework.dao.EmptyResultDataAccessException ex) {
            throw notFound();
        }
    }

    private MetadataModels.DbTree dbRow(Principal principal, long id) {
        try {
            return jdbc.queryForObject("SELECT id, datasource_id, db_type, db_name, schema_name, status, version "
                + "FROM mc_db WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", args(principal).addValue("id", id),
                (rs, row) -> new MetadataModels.DbTree(rs.getString("id"), rs.getString("datasource_id"),
                    rs.getString("db_type"), rs.getString("db_name"), rs.getString("schema_name"),
                    rs.getString("status"), rs.getInt("version")));
        } catch (org.springframework.dao.EmptyResultDataAccessException ex) {
            throw notFound();
        }
    }

    private Map<String, Object> columnRow(Principal principal, long columnId) {
        Map<String, Object> row = jdbc.queryForMap("SELECT c.id, c.table_id, t.status AS table_status "
            + "FROM mc_column c JOIN mc_table t ON t.tenant_id=c.tenant_id AND t.id=c.table_id "
            + "WHERE c.tenant_id=:tenant AND c.id=:id AND c.del_flag='0'", args(principal).addValue("id", columnId));
        if (row == null || row.isEmpty()) throw notFound();
        return row;
    }

    private void logTable(long tenantId, long tableId, int version, String name, String comment, String db,
        String schema, String updateType, String message) {
        jdbc.update("INSERT INTO mc_table_log (tenant_id,table_id,version,db_id,datasource_id,table_name,"
            + "table_comment,db_name,schema_name,update_type,update_msg,create_by,creator_id) "
            + "SELECT :tenant,:table,:version,db_id,datasource_id,:name,:comment,db_name,schema_name,:type,:msg,"
            + ":actor,0 FROM mc_table WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", tenantId).addValue("table", tableId).addValue("version", version)
                .addValue("name", name).addValue("comment", comment).addValue("type", updateType)
                .addValue("msg", message).addValue("id", tableId).addValue("actor", "manual"));
    }

    private static void validate(MetadataModels.TableInput input) {
        if (input == null || input.tableName() == null || input.tableName().isBlank()
            || input.tableName().trim().length() > 256 || input.dbId() == null || input.dbId().isBlank()
            || (input.tableComment() != null && input.tableComment().length() > 2000)
            || (input.description() != null && input.description().length() > 512)
            || (input.remark() != null && input.remark().length() > 512)) {
            throw bad("表单字段无效，请检查后重试");
        }
    }
}
