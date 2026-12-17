package tech.wdata.modeling;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.wdata.modeling.ModelingModels.DataElement;
import tech.wdata.modeling.ModelingModels.DataElementInput;
import tech.wdata.modeling.ModelingModels.DataElementQuery;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

/**
 * Data elements and code tables (qData dp_data_elem). One record of type '1' is a data element, type '2' a
 * code table whose dictionary and mappings live in {@link DataElementCodeService}. Every record sits in a
 * category of this domain, referred to by the category code.
 */
@Service
public class DataElementService {
    static final String NOT_FOUND = "数据元不存在或无权访问";
    static final String CODE_TABLE_ONLY = "只有代码表类型的数据元可以维护代码字典与代码映射";
    private static final String TYPE_IMMUTABLE = "数据元类型创建后不可修改";
    private static final String CATEGORY_INVALID = "所选类目不存在或已停用";
    private static final String TYPE_INVALID = "字段类型无效";
    /** qData's `column_type` dictionary; DATETIME drops the leading blank the seed carries. */
    static final Set<String> COLUMN_TYPES = Set.of("TINYINT", "INTEGER", "BIGINT", "DECIMAL", "NUMERIC", "FLOAT",
        "DOUBLE", "NUMBER", "CHAR", "VARCHAR", "VARCHAR2", "TEXT", "DATE", "TIMESTAMP", "DATETIME");
    private static final Map<String, String> SORTS = Map.of(
        "id,asc", " ORDER BY e.id ASC",
        "id,desc", " ORDER BY e.id DESC",
        "createTime,asc", " ORDER BY e.create_time ASC,e.id ASC",
        "createTime,desc", " ORDER BY e.create_time DESC,e.id DESC",
        "updateTime,asc", " ORDER BY e.update_time ASC,e.id ASC",
        "updateTime,desc", " ORDER BY e.update_time DESC,e.id DESC");
    private static final String SELECT = "SELECT e.id, e.name, e.eng_name, e.cat_code, c.name AS category_name, "
        + "e.type, e.column_type, e.status, e.description, e.document_id, e.owner_user_id, e.remark, "
        + "e.create_by, e.create_time, e.update_by, e.update_time "
        + "FROM dp_data_elem e LEFT JOIN dm_category c "
        + "ON c.tenant_id=e.tenant_id AND c.code=e.cat_code AND c.del_flag='0' "
        + "WHERE e.tenant_id=:tenant AND e.del_flag='0'";
    private static final RowMapper<DataElement> MAPPER = DataElementService::read;

    private final NamedParameterJdbcTemplate jdbc;
    private final IdentityClient identity;

    public DataElementService(NamedParameterJdbcTemplate jdbc, IdentityClient identity) {
        this.jdbc = jdbc;
        this.identity = identity;
    }

    public Page<DataElement> list(Principal principal, DataElementQuery query) {
        principal.require("dp:dataElem:list");
        String type = blankToNull(query.type());
        String status = blankToNull(query.status());
        if (query.page() < 1 || query.size() < 1 || query.size() > 100
            || (long) query.page() * query.size() > 1_000_000L
            || over(query.name(), 128) || over(query.engName(), 128) || over(query.catCode(), 64)
            || (type != null && !Set.of("1", "2").contains(type))
            || (status != null && !Set.of("0", "1").contains(status))) {
            throw ModelingSupport.bad("分页或筛选条件无效");
        }
        String sort = SORTS.get(query.sort() == null || query.sort().isBlank() ? "createTime,desc" : query.sort());
        if (sort == null) throw ModelingSupport.bad("分页或筛选条件无效");
        StringBuilder where = new StringBuilder();
        MapSqlParameterSource values = ModelingSupport.args(principal);
        if (notBlank(query.name())) {
            where.append(" AND e.name LIKE :name");
            values.addValue("name", "%" + ModelingSupport.escapeLike(query.name().trim()) + "%");
        }
        if (notBlank(query.engName())) {
            where.append(" AND e.eng_name LIKE :engName");
            values.addValue("engName", "%" + ModelingSupport.escapeLike(query.engName().trim()) + "%");
        }
        if (type != null) {
            where.append(" AND e.type = :type");
            values.addValue("type", type);
        }
        if (notBlank(query.catCode())) {
            where.append(" AND e.cat_code = :catCode");
            values.addValue("catCode", query.catCode().trim());
        }
        if (status != null) {
            where.append(" AND e.status = :status");
            values.addValue("status", status);
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM dp_data_elem e WHERE e.tenant_id=:tenant "
            + "AND e.del_flag='0'" + where, values, Long.class);
        values.addValue("limit", query.size()).addValue("offset", (long) (query.page() - 1) * query.size());
        List<DataElement> rows = jdbc.query(SELECT + where + sort + " LIMIT :limit OFFSET :offset", values, MAPPER);
        return new Page<>(rows, total == null ? 0 : total);
    }

    public DataElement get(Principal principal, long id) {
        principal.require("dp:dataElem:query");
        return find(principal, id);
    }

    @Transactional
    public long create(Principal principal, DataElementInput input) {
        principal.require("dp:dataElem:add");
        requireCategory(principal, input.catCode());
        String columnType = columnType(input.columnType());
        Long owner = ownerOf(principal, input.ownerUserId());
        String status = input.status() == null ? "1" : input.status();
        Long document = documentOf(principal, input.documentId());
        Long id = jdbc.queryForObject("INSERT INTO dp_data_elem (tenant_id,name,eng_name,cat_code,type,"
            + "column_type,status,description,owner_user_id,document_id,remark,create_by,creator_id,"
            + "update_by,updater_id) VALUES (:tenant,:name,:engName,:catCode,:type,:columnType,:status,"
            + ":description,:owner,:document,:remark,:actor,:user,:actor,:user) RETURNING id",
            values(principal, input, owner).addValue("type", input.type()).addValue("status", status)
                .addValue("document", document), Long.class);
        if (id == null) throw new IllegalStateException("Data element insert returned no id");
        return id;
    }

    @Transactional
    public void update(Principal principal, long id, DataElementInput input) {
        principal.require("dp:dataElem:edit");
        DataElement previous = find(principal, id);
        if (!input.type().equals(previous.type())) throw ModelingSupport.conflict(TYPE_IMMUTABLE);
        // An element may stay in a category that was disabled after it was assigned.
        if (!input.catCode().trim().equals(previous.catCode())) requireCategory(principal, input.catCode());
        columnType(input.columnType());
        Long owner = ownerOf(principal, input.ownerUserId());
        String status = input.status() == null ? previous.status() : input.status();
        // An unchanged reference is kept as it is, so a standard that was removed afterwards does not lock
        // the element's other fields; a new reference must exist; no reference clears it.
        Long document;
        if (input.documentId() == null) {
            document = null;
        } else if (input.documentId().equals(previous.documentId())) {
            document = Long.parseLong(previous.documentId());
        } else {
            document = documentOf(principal, input.documentId());
        }
        int updated = jdbc.update("UPDATE dp_data_elem SET name=:name, eng_name=:engName, cat_code=:catCode, "
            + "column_type=:columnType, status=:status, description=:description, owner_user_id=:owner, "
            + "document_id=:document, remark=:remark, update_by=:actor, updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            values(principal, input, owner).addValue("id", id).addValue("status", status)
                .addValue("document", document));
        if (updated != 1) throw ModelingSupport.notFound(NOT_FOUND);
    }

    public void changeStatus(Principal principal, long id, StatusInput input) {
        principal.require("dp:dataElem:edit");
        String current;
        try {
            current = jdbc.queryForObject("SELECT status FROM dp_data_elem WHERE tenant_id=:tenant AND id=:id "
                + "AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id), String.class);
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
        if (current.equals(input.validFlag())) return;
        jdbc.update("UPDATE dp_data_elem SET status=:valid,update_by=:actor,updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            ModelingSupport.args(principal).addValue("id", id).addValue("valid", input.validFlag()));
    }

    private DataElement find(Principal principal, long id) {
        try {
            return jdbc.queryForObject(SELECT + " AND e.id=:id", ModelingSupport.args(principal).addValue("id", id),
                MAPPER);
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
    }

    /**
     * Logical delete; refused while a model column refers to the element. Its dictionary, mappings,
     * rule relations and asset relations are retired with it.
     */
    @Transactional
    public void delete(Principal principal, long id) {
        principal.require("dp:dataElem:remove");
        find(principal, id);
        long references = ModelingSupport.active(jdbc, principal, "dp_model_column", "c", "c.data_elem_id=:id", ModelingSupport.of("id", id));
        if (references > 0) throw ModelingSupport.conflict("数据元被模型字段关联，不能删除");
        for (String table : List.of("dp_data_elem_code", "dp_code_map", "dp_data_elem_rule_rel",
                "dp_data_elem_asset_rel")) {
            ModelingSupport.retire(jdbc, principal, table, "data_element_id=:id", ModelingSupport.of("id", id));
        }
        ModelingSupport.retire(jdbc, principal, "dp_data_elem", "id=:id", ModelingSupport.of("id", id));
    }

    /** The standard a new reference names must exist; no reference is fine. */
    private Long documentOf(Principal principal, String documentId) {
        if (documentId == null || documentId.isBlank()) return null;
        long id = ModelingSupport.parseId(documentId);
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dp_document WHERE tenant_id=:tenant "
            + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id), Integer.class);
        if (count == null || count != 1) throw ModelingSupport.bad(StandardService.INVALID_REFERENCE);
        return id;
    }

    /** The category must exist, be undeleted and be enabled. */
    private void requireCategory(Principal principal, String catCode) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dm_category WHERE tenant_id=:tenant "
            + "AND code=:code AND del_flag='0' AND valid_flag='1'",
            ModelingSupport.args(principal).addValue("code", catCode.trim()), Integer.class);
        if (count == null || count != 1) throw ModelingSupport.bad(CATEGORY_INVALID);
    }

    private String columnType(String value) {
        String type = ModelingSupport.blankToNull(value);
        if (type == null) return null;
        type = type.trim().toUpperCase(Locale.ROOT);
        if (!COLUMN_TYPES.contains(type)) throw ModelingSupport.bad(TYPE_INVALID);
        return type;
    }

    private Long ownerOf(Principal principal, String ownerUserId) {
        if (ownerUserId == null || ownerUserId.isBlank()) return null;
        return ModelingSupport.ownerOf(identity, principal, ownerUserId);
    }

    private static MapSqlParameterSource values(Principal principal, DataElementInput input, Long owner) {
        return ModelingSupport.args(principal)
            .addValue("name", input.name().trim())
            .addValue("engName", input.engName().trim())
            .addValue("catCode", input.catCode().trim())
            .addValue("columnType", ModelingSupport.blankToNull(input.columnType()) == null ? null
                : input.columnType().trim().toUpperCase(Locale.ROOT))
            .addValue("description", ModelingSupport.blankToNull(input.description()))
            .addValue("owner", owner)
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
    }

    private static DataElement read(ResultSet rs, int rowNum) throws SQLException {
        long documentId = rs.getLong("document_id");
        boolean hasDocument = !rs.wasNull();
        long owner = rs.getLong("owner_user_id");
        boolean hasOwner = !rs.wasNull();
        return new DataElement(Long.toString(rs.getLong("id")), rs.getString("name"), rs.getString("eng_name"),
            rs.getString("cat_code"), rs.getString("category_name"), rs.getString("type"),
            rs.getString("column_type"), rs.getString("status"), rs.getString("description"),
            hasDocument ? Long.toString(documentId) : null, hasOwner ? Long.toString(owner) : null,
            rs.getString("remark"), rs.getString("create_by"), ModelingSupport.instant(rs, "create_time"),
            rs.getString("update_by"), ModelingSupport.instant(rs, "update_time"));
    }

    private static boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }

    private static boolean over(String value, int max) {
        return value != null && value.length() > max;
    }
}
