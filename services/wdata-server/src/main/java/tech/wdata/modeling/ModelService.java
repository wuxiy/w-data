package tech.wdata.modeling;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.wdata.modeling.ModelingModels.Model;
import tech.wdata.modeling.ModelingModels.ModelInput;
import tech.wdata.modeling.ModelingModels.ModelQuery;
import tech.wdata.modeling.ModelingModels.ModelRef;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient.Principal;

/**
 * Logical models (qData dp_model). A model's code is the table name it will be materialized as, unique
 * inside the tenant. Where it sits depends on its table type: a detail, summary or dimension table takes a
 * warehouse layer, a data domain and a business category; an application table takes a theme domain. The
 * table type cannot change after creation (qData locks the select when editing).
 */
@Service
public class ModelService {
    static final String NOT_FOUND = "模型不存在或无权访问";
    static final String TYPE_IMMUTABLE = "模型表类型创建后不可修改";
    private static final String NAME_TAKEN = "已存在相同编码的模型，请修改模型编码";
    private static final String PLACEHOLDER = "表类型为「%s」的模型需要选择%s";
    private static final String LAYER_INVALID = "所选数仓分层不存在或已停用";
    private static final String DOMAIN_INVALID = "所选数据分域不存在或已停用";
    private static final String CATEGORY_INVALID = "所选业务分类不存在或已停用";
    private static final String THEME_INVALID = "所选主题域不存在或已停用";
    private static final String ELEM_CATEGORY_INVALID = "所选类目不存在或已停用";
    private static final String STANDARD_INVALID = "所选标准不存在";
    private static final Map<String, String> SORTS = Map.of(
        "id,asc", " ORDER BY m.id ASC",
        "id,desc", " ORDER BY m.id DESC",
        "modelName,asc", " ORDER BY m.model_name ASC,m.id ASC",
        "modelName,desc", " ORDER BY m.model_name DESC,m.id DESC",
        "createTime,asc", " ORDER BY m.create_time ASC,m.id ASC",
        "createTime,desc", " ORDER BY m.create_time DESC,m.id DESC",
        "updateTime,asc", " ORDER BY m.update_time ASC,m.id ASC",
        "updateTime,desc", " ORDER BY m.update_time DESC,m.id DESC");
    private static final String SELECT = "SELECT m.id, m.model_name, m.model_comment, m.cat_code, "
        + "c.name AS category_name, m.status, m.create_type, m.datasource_id, m.contact, m.contact_number, "
        + "m.description, m.valid_flag, m.document_id, m.table_type, m.data_layer_id, "
        + "l.name AS data_layer_name, m.data_domain_id, d.name AS data_domain_name, m.business_category_id, "
        + "b.name AS business_category_name, m.business_category_code, m.theme_domain_id, "
        + "t.name AS theme_domain_name, m.theme_domain_code, m.remark, m.create_by, m.create_time, "
        + "m.update_by, m.update_time FROM dp_model m "
        + "LEFT JOIN dm_category c ON c.tenant_id=m.tenant_id AND c.code=m.cat_code AND c.del_flag='0' "
        + "LEFT JOIN dm_data_layer l ON l.tenant_id=m.tenant_id AND l.id=m.data_layer_id AND l.del_flag='0' "
        + "LEFT JOIN dm_data_domain d ON d.tenant_id=m.tenant_id AND d.id=m.data_domain_id AND d.del_flag='0' "
        + "LEFT JOIN dm_business_category b ON b.tenant_id=m.tenant_id AND b.id=m.business_category_id "
        + "AND b.del_flag='0' "
        + "LEFT JOIN dm_theme_domain t ON t.tenant_id=m.tenant_id AND t.id=m.theme_domain_id AND t.del_flag='0' "
        + "WHERE m.tenant_id=:tenant AND m.del_flag='0'";
    private static final RowMapper<Model> MAPPER = ModelService::read;

    private final NamedParameterJdbcTemplate jdbc;

    public ModelService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Page<Model> list(Principal principal, ModelQuery query) {
        principal.require("dp:model:list");
        String tableType = blankToNull(query.tableType());
        String createType = blankToNull(query.createType());
        String status = blankToNull(query.status());
        String validFlag = blankToNull(query.validFlag());
        if (query.page() < 1 || query.size() < 1 || query.size() > 100
            || (long) query.page() * query.size() > 1_000_000L
            || over(query.keyword(), 256) || over(query.catCode(), 64)
            || (tableType != null && !Set.of("1", "2", "3", "4").contains(tableType))
            || (createType != null && !Set.of("1", "2").contains(createType))
            || (status != null && !Set.of("0", "1").contains(status))
            || (validFlag != null && !Set.of("0", "1").contains(validFlag))) {
            throw ModelingSupport.bad("分页或筛选条件无效");
        }
        String sort = SORTS.get(query.sort() == null || query.sort().isBlank() ? "createTime,desc" : query.sort());
        if (sort == null) throw ModelingSupport.bad("分页或筛选条件无效");
        StringBuilder where = new StringBuilder();
        MapSqlParameterSource values = ModelingSupport.args(principal);
        if (notBlank(query.keyword())) {
            where.append(" AND (m.model_name LIKE :keyword OR m.model_comment LIKE :keyword)");
            values.addValue("keyword", "%" + ModelingSupport.escapeLike(query.keyword().trim()) + "%");
        }
        if (notBlank(query.catCode())) {
            where.append(" AND m.cat_code = :catCode");
            values.addValue("catCode", query.catCode().trim());
        }
        for (String filter : List.of("tableType", "createType", "status", "validFlag")) {
            String value = switch (filter) {
                case "tableType" -> tableType;
                case "createType" -> createType;
                case "status" -> status;
                default -> validFlag;
            };
            if (value != null) {
                where.append(" AND m.").append(columnOf(filter)).append(" = :").append(filter);
                values.addValue(filter, value);
            }
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM dp_model m WHERE m.tenant_id=:tenant "
            + "AND m.del_flag='0'" + where, values, Long.class);
        values.addValue("limit", query.size()).addValue("offset", (long) (query.page() - 1) * query.size());
        List<Model> rows = jdbc.query(SELECT + where + sort + " LIMIT :limit OFFSET :offset", values, MAPPER);
        return new Page<>(rows, total == null ? 0 : total);
    }

    private static String columnOf(String filter) {
        return switch (filter) {
            case "tableType" -> "table_type";
            case "createType" -> "create_type";
            case "validFlag" -> "valid_flag";
            default -> "status";
        };
    }

    public Model get(Principal principal, long id) {
        principal.require("dp:model:query");
        return find(principal, id);
    }

    @Transactional
    public long create(Principal principal, ModelInput input) {
        principal.require("dp:model:add");
        Placement placement = placement(principal, input, null);
        MapSqlParameterSource values = placement.into(values(principal, input))
            .addValue("status", "0").addValue("createType", "1");
        try {
            Long id = jdbc.queryForObject("INSERT INTO dp_model (tenant_id,model_name,model_comment,cat_code,"
                + "status,create_type,contact,contact_number,description,valid_flag,document_id,table_type,"
                + "data_layer_id,data_domain_id,business_category_id,business_category_code,theme_domain_id,"
                + "theme_domain_code,remark,create_by,creator_id,update_by,updater_id) VALUES "
                + "(:tenant,:modelName,:modelComment,:catCode,:status,:createType,:contact,:contactNumber,"
                + ":description,:validFlag,:document,:tableType,:layer,:domain,:businessCategory,"
                + ":businessCategoryCode,:themeDomain,:themeDomainCode,:remark,:actor,:user,:actor,:user) "
                + "RETURNING id", values, Long.class);
            if (id == null) throw new IllegalStateException("Model insert returned no id");
            return id;
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(NAME_TAKEN);
        }
    }

    @Transactional
    public void update(Principal principal, long id, ModelInput input) {
        principal.require("dp:model:edit");
        Model previous = find(principal, id);
        if (!input.tableType().equals(previous.tableType())) throw ModelingSupport.conflict(TYPE_IMMUTABLE);
        Placement placement = placement(principal, input, previous);
        MapSqlParameterSource values = placement.into(values(principal, input)).addValue("id", id)
            .addValue("status", previous.status()).addValue("createType", previous.createType());
        try {
            int updated = jdbc.update("UPDATE dp_model SET model_name=:modelName, model_comment=:modelComment, "
                + "cat_code=:catCode, contact=:contact, contact_number=:contactNumber, description=:description, "
                + "valid_flag=:validFlag, document_id=:document, table_type=:tableType, "
                + "data_layer_id=:layer, data_domain_id=:domain, business_category_id=:businessCategory, "
                + "business_category_code=:businessCategoryCode, theme_domain_id=:themeDomain, "
                + "theme_domain_code=:themeDomainCode, remark=:remark, update_by=:actor, updater_id=:user, "
                + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", values);
            if (updated != 1) throw ModelingSupport.notFound(NOT_FOUND);
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(NAME_TAKEN);
        }
    }

    public void changeStatus(Principal principal, long id, StatusInput input) {
        principal.require("dp:model:edit");
        String current;
        try {
            current = jdbc.queryForObject("SELECT valid_flag FROM dp_model WHERE tenant_id=:tenant AND id=:id "
                + "AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id), String.class);
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
        if (current.equals(input.validFlag())) return;
        jdbc.update("UPDATE dp_model SET valid_flag=:valid,update_by=:actor,updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            ModelingSupport.args(principal).addValue("id", id).addValue("valid", input.validFlag()));
    }

    /** Logical delete with the model's columns; refused while any materialization record refers to the model. */
    @Transactional
    public void delete(Principal principal, long id) {
        principal.require("dp:model:remove");
        find(principal, id);
        long references = ModelingSupport.active(jdbc, principal, "dp_model_materialized", "r", "r.model_id=:id", ModelingSupport.of("id", id));
        if (references > 0) throw ModelingSupport.conflict("模型有物化记录，不能删除");
        ModelingSupport.retire(jdbc, principal, "dp_model_column", "model_id=:id", ModelingSupport.of("id", id));
        ModelingSupport.retire(jdbc, principal, "dp_model", "id=:id", ModelingSupport.of("id", id));
    }

    /** The models placed in a business category, for that category's detail. */
    public List<ModelRef> ofBusinessCategory(Principal principal, long categoryId) {
        principal.require("dp:businesscategory:query");
        requireRow(principal, "dm_business_category", categoryId, BusinessCategoryService.NOT_FOUND);
        return refs("m.business_category_id=:ref", principal, categoryId);
    }

    /** The models that follow a standard, for that standard's detail. */
    public List<ModelRef> ofStandard(Principal principal, long standardId) {
        principal.require("dp:document:query");
        requireRow(principal, "dp_document", standardId, StandardService.NOT_FOUND);
        return refs("m.document_id=:ref", principal, standardId);
    }

    private List<ModelRef> refs(String condition, Principal principal, long refId) {
        return jdbc.query("SELECT m.id, m.model_name, m.model_comment, m.table_type, m.status, m.valid_flag "
            + "FROM dp_model m WHERE m.tenant_id=:tenant AND m.del_flag='0' AND " + condition + " "
            + "ORDER BY m.table_type, m.model_name, m.id LIMIT 200",
            ModelingSupport.args(principal).addValue("ref", refId),
            (rs, row) -> new ModelRef(Long.toString(rs.getLong("id")), rs.getString("model_name"),
                rs.getString("model_comment"), rs.getString("table_type"), rs.getString("status"),
                rs.getString("valid_flag")));
    }

    private void requireRow(Principal principal, String table, long id, String notFound) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE tenant_id=:tenant "
            + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id), Integer.class);
        if (count == null || count != 1) throw ModelingSupport.notFound(notFound);
    }

    private Model find(Principal principal, long id) {
        try {
            return jdbc.queryForObject(SELECT + " AND m.id=:id", ModelingSupport.args(principal).addValue("id", id),
                MAPPER);
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
    }

    /**
     * Where the model sits, resolved by its table type. A reference that stays the same is kept without a
     * lookup, so a row disabled or removed afterwards does not lock the model; a new one must name an
     * enabled row; the other kind's references are cleared.
     */
    private Placement placement(Principal principal, ModelInput input, Model previous) {
        boolean application = "4".equals(input.tableType());
        if (application) {
            if (blank(input.themeDomainId())) throw ModelingSupport.bad(String.format(PLACEHOLDER, "应用表", "主题域"));
        } else if (blank(input.dataLayerId()) || blank(input.dataDomainId()) || blank(input.businessCategoryId())) {
            throw ModelingSupport.bad(String.format(PLACEHOLDER, "非应用表", "数仓分层、数据分域与业务分类"));
        }
        String previousCat = previous == null ? null : previous.catCode();
        if (!input.catCode().trim().equals(previousCat)) {
            Integer count = jdbc.queryForObject("SELECT count(*) FROM dm_category WHERE tenant_id=:tenant "
                + "AND code=:code AND del_flag='0' AND valid_flag='1'",
                ModelingSupport.args(principal).addValue("code", input.catCode().trim()), Integer.class);
            if (count == null || count != 1) throw ModelingSupport.bad(ELEM_CATEGORY_INVALID);
        }
        Long document = resolve(principal, input.documentId(),
            previous == null ? null : previous.documentId(), "dp_document", STANDARD_INVALID, false);
        if (application) {
            String previousTheme = previous == null ? null : previous.themeDomainId();
            Long theme = resolve(principal, input.themeDomainId(), previousTheme, "dm_theme_domain", THEME_INVALID, true);
            String code = theme != null && theme.toString().equals(previousTheme) ? previous.themeDomainCode()
                : codeOf(principal, "dm_theme_domain", theme);
            return new Placement(null, null, null, null, theme, code, document);
        }
        String previousBusiness = previous == null ? null : previous.businessCategoryId();
        Long business = resolve(principal, input.businessCategoryId(), previousBusiness,
            "dm_business_category", CATEGORY_INVALID, true);
        String businessCode = business != null && business.toString().equals(previousBusiness)
            ? previous.businessCategoryCode() : codeOf(principal, "dm_business_category", business);
        return new Placement(
            resolve(principal, input.dataLayerId(), previous == null ? null : previous.dataLayerId(),
                "dm_data_layer", LAYER_INVALID, true),
            resolve(principal, input.dataDomainId(), previous == null ? null : previous.dataDomainId(),
                "dm_data_domain", DOMAIN_INVALID, true),
            business, businessCode, null, null, document);
    }

    /** Null when absent; kept as it is when unchanged; otherwise the id of an existing row. */
    private Long resolve(Principal principal, String input, String previous, String table, String message,
        boolean mustBeEnabled) {
        if (blank(input)) return null;
        if (input.equals(previous)) return Long.parseLong(previous);
        long id = ModelingSupport.parseId(input);
        Integer count = jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE tenant_id=:tenant "
            + "AND id=:id AND del_flag='0'" + (mustBeEnabled ? " AND valid_flag='1'" : ""),
            ModelingSupport.args(principal).addValue("id", id), Integer.class);
        if (count == null || count != 1) throw ModelingSupport.bad(message);
        return id;
    }

    private String codeOf(Principal principal, String table, Long id) {
        if (id == null) return null;
        return jdbc.queryForObject("SELECT code FROM " + table + " WHERE tenant_id=:tenant AND id=:id",
            ModelingSupport.args(principal).addValue("id", id), String.class);
    }

    private static MapSqlParameterSource values(Principal principal, ModelInput input) {
        return ModelingSupport.args(principal)
            .addValue("modelName", input.modelName().trim())
            .addValue("modelComment", input.modelComment().trim())
            .addValue("catCode", input.catCode().trim())
            .addValue("contact", ModelingSupport.blankToNull(input.contact()))
            .addValue("contactNumber", ModelingSupport.blankToNull(input.contactNumber()))
            .addValue("description", ModelingSupport.blankToNull(input.description()))
            .addValue("validFlag", input.validFlag())
            .addValue("tableType", input.tableType())
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
    }

    /** The resolved references of one save; every field may be null. */
    private record Placement(Long layer, Long domain, Long businessCategory, String businessCategoryCode,
        Long themeDomain, String themeDomainCode, Long document) {
        MapSqlParameterSource into(MapSqlParameterSource values) {
            return values.addValue("layer", layer).addValue("domain", domain)
                .addValue("businessCategory", businessCategory).addValue("businessCategoryCode", businessCategoryCode)
                .addValue("themeDomain", themeDomain).addValue("themeDomainCode", themeDomainCode)
                .addValue("document", document);
        }
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    private static Model read(ResultSet rs, int rowNum) throws SQLException {
        return new Model(id(rs, "id"), rs.getString("model_name"), rs.getString("model_comment"),
            rs.getString("cat_code"), rs.getString("category_name"), rs.getString("status"),
            rs.getString("create_type"), id(rs, "datasource_id"), rs.getString("contact"),
            rs.getString("contact_number"), rs.getString("description"), rs.getString("valid_flag"),
            id(rs, "document_id"), rs.getString("table_type"), id(rs, "data_layer_id"),
            rs.getString("data_layer_name"), id(rs, "data_domain_id"), rs.getString("data_domain_name"),
            id(rs, "business_category_id"), rs.getString("business_category_name"),
            rs.getString("business_category_code"), id(rs, "theme_domain_id"), rs.getString("theme_domain_name"),
            rs.getString("theme_domain_code"), rs.getString("remark"), rs.getString("create_by"),
            ModelingSupport.instant(rs, "create_time"), rs.getString("update_by"),
            ModelingSupport.instant(rs, "update_time"));
    }

    private static String id(ResultSet rs, String column) throws SQLException {
        long value = rs.getLong(column);
        return rs.wasNull() ? null : Long.toString(value);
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
