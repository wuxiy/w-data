package tech.wdata.modeling;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.wdata.modeling.ModelingModels.BusinessCategory;
import tech.wdata.modeling.ModelingModels.BusinessCategoryInput;
import tech.wdata.modeling.ModelingModels.DataDomainRef;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

/**
 * Business categories (qData dm_business_category): a per-tenant tree with a hierarchical code and an owner,
 * each relating to a set of data domains through dm_business_domain_rel. qData refuses to edit or delete an
 * enabled category in its page; w-data enforces that in the service as well.
 */
@Service
public class BusinessCategoryService {
    static final String NOT_FOUND = "业务分类不存在或无权访问";
    private static final String TABLE = "dm_business_category";
    private static final String CODE_CLASH = "业务分类编码生成冲突，请重试";
    private static final String CYCLE = "上级业务分类不能选择自身或其后代";
    private static final String ENABLED = "请先停用业务分类再修改";
    private static final String DISABLE_FIRST = "请先停用业务分类再删除";
    private static final String PARENT_DISABLED = "上级业务分类未启用，请先启用上级";
    private static final String DOMAIN_INVALID = "关联的数据分域无效";
    private static final String SELECT = "SELECT c.id, c.parent_id, c.code, c.name, c.eng_name, c.sort_order, "
        + "c.owner_user_id, c.description, c.valid_flag, c.remark, c.create_by, c.create_time, c.update_by, "
        + "c.update_time FROM dm_business_category c WHERE c.tenant_id=:tenant AND c.del_flag='0' "
        + "ORDER BY c.sort_order, c.code, c.id";

    private final NamedParameterJdbcTemplate jdbc;
    private final IdentityClient identity;

    public BusinessCategoryService(NamedParameterJdbcTemplate jdbc, IdentityClient identity) {
        this.jdbc = jdbc;
        this.identity = identity;
    }

    public List<BusinessCategory> tree(Principal principal) {
        principal.require("dm:businesscategory:list");
        List<BusinessCategory> rows = jdbc.query(SELECT, ModelingSupport.args(principal), BusinessCategoryService::read);
        Map<Long, List<DataDomainRef>> domains = domainsOf(principal);
        Map<Long, BusinessCategory> byId = new LinkedHashMap<>();
        for (BusinessCategory row : rows) {
            row.dataDomains().addAll(domains.getOrDefault(Long.parseLong(row.id()), List.of()));
            byId.put(Long.parseLong(row.id()), row);
        }
        List<BusinessCategory> roots = new ArrayList<>();
        for (BusinessCategory row : rows) {
            BusinessCategory parent = byId.get(Long.parseLong(row.parentId()));
            if (parent == null) roots.add(row);
            else parent.children().add(row);
        }
        return roots;
    }

    public BusinessCategory get(Principal principal, long id) {
        principal.require("dm:businesscategory:query");
        BusinessCategory row;
        try {
            row = jdbc.queryForObject("SELECT c.id, c.parent_id, c.code, c.name, c.eng_name, c.sort_order, "
                + "c.owner_user_id, c.description, c.valid_flag, c.remark, c.create_by, c.create_time, "
                + "c.update_by, c.update_time FROM dm_business_category c WHERE c.tenant_id=:tenant "
                + "AND c.id=:id AND c.del_flag='0'", ModelingSupport.args(principal).addValue("id", id),
                BusinessCategoryService::read);
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
        row.dataDomains().addAll(jdbc.query("SELECT r.data_domain_id, d.name, d.eng_name "
            + "FROM dm_business_domain_rel r LEFT JOIN dm_data_domain d "
            + "ON d.tenant_id=r.tenant_id AND d.id=r.data_domain_id AND d.del_flag='0' "
            + "WHERE r.tenant_id=:tenant AND r.business_category_id=:id ORDER BY r.data_domain_id",
            ModelingSupport.args(principal).addValue("id", id), (rs, rowNum) -> readDomain(rs, 1)));
        return row;
    }

    @Transactional
    public long create(Principal principal, BusinessCategoryInput input) {
        principal.require("dm:businesscategory:add");
        long parent = ModelingSupport.parseId(input.parentId());
        if (parent != 0) requireRow(principal, parent);
        long owner = ModelingSupport.ownerOf(identity, principal, input.ownerUserId());
        List<Long> domains = requireDomains(principal, input.dataDomainIds());
        String code = HierarchyCodes.next(jdbc, principal, TABLE, parent, NOT_FOUND);
        try {
            Long id = jdbc.queryForObject("INSERT INTO dm_business_category (tenant_id,code,name,eng_name,"
                + "parent_id,sort_order,description,owner_user_id,valid_flag,remark,create_by,creator_id,"
                + "update_by,updater_id) VALUES (:tenant,:code,:name,:engName,:parent,:sort,:description,"
                + ":owner,'1',:remark,:actor,:user,:actor,:user) RETURNING id",
                values(principal, input, owner).addValue("code", code).addValue("parent", parent), Long.class);
            if (id == null) throw new IllegalStateException("Business category insert returned no id");
            insertDomains(principal, id, domains);
            return id;
        } catch (DataIntegrityViolationException ex) {
            // Two concurrent creates under one parent can derive the same sibling code.
            throw ModelingSupport.conflict(CODE_CLASH);
        }
    }

    @Transactional
    public void update(Principal principal, long id, BusinessCategoryInput input) {
        principal.require("dm:businesscategory:edit");
        Row previous = requireRow(principal, id);
        if ("1".equals(previous.validFlag())) throw ModelingSupport.conflict(ENABLED);
        long parent = ModelingSupport.parseId(input.parentId());
        if (parent != 0) requireRow(principal, parent);
        if (parent == id || HierarchyCodes.isDescendant(jdbc, principal, TABLE, id, parent)) {
            throw ModelingSupport.conflict(CYCLE);
        }
        long owner = ModelingSupport.ownerOf(identity, principal, input.ownerUserId());
        List<Long> domains = requireDomains(principal, input.dataDomainIds());
        String code = previous.code();
        if (parent != previous.parentId()) code = HierarchyCodes.next(jdbc, principal, TABLE, parent, NOT_FOUND);
        try {
            int updated = jdbc.update("UPDATE dm_business_category SET code=:code, name=:name, eng_name=:engName, "
                + "parent_id=:parent, sort_order=:sort, description=:description, owner_user_id=:owner, "
                + "remark=:remark, update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                values(principal, input, owner).addValue("id", id).addValue("code", code).addValue("parent", parent));
            if (updated != 1) throw ModelingSupport.notFound(NOT_FOUND);
            // The related data domains are one set on the form: replace it as a whole.
            jdbc.update("DELETE FROM dm_business_domain_rel WHERE tenant_id=:tenant AND business_category_id=:id",
                ModelingSupport.args(principal).addValue("id", id));
            insertDomains(principal, id, domains);
            if (!code.equals(previous.code())) HierarchyCodes.renameSubtree(jdbc, principal, TABLE, id, code);
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(CODE_CLASH);
        }
    }

    public void changeStatus(Principal principal, long id, StatusInput input) {
        principal.require("dm:businesscategory:edit");
        Row current = requireRow(principal, id);
        if (current.validFlag().equals(input.validFlag())) return;
        if ("1".equals(input.validFlag())) {
            HierarchyCodes.requireEnabledParent(jdbc, principal, TABLE, current.parentId(), PARENT_DISABLED);
        }
        jdbc.update("UPDATE dm_business_category SET valid_flag=:valid,update_by=:actor,updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            ModelingSupport.args(principal).addValue("id", id).addValue("valid", input.validFlag()));
        if ("0".equals(input.validFlag())) {
            HierarchyCodes.disableDescendants(jdbc, principal, TABLE, id, current.code());
        }
    }

    /**
     * Logical delete; refused while the category has children or a model is placed in it. Its relations
     * to data domains are links, not records: they go with the category the same way an edit replaces them.
     */
    @Transactional
    public void delete(Principal principal, long id) {
        principal.require("dm:businesscategory:remove");
        long references = ModelingSupport.active(jdbc, principal, "dm_business_category", "c", "c.parent_id=:id", ModelingSupport.of("id", id))
            + ModelingSupport.active(jdbc, principal, "dp_model", "m", "m.business_category_id=:id", ModelingSupport.of("id", id));
        if (references > 0) throw ModelingSupport.conflict("业务分类有下级或被模型引用，不能删除");
        // qData keeps an enabled category read-only in its page, so it has to be disabled before it goes.
        if ("1".equals(requireRow(principal, id).validFlag())) throw ModelingSupport.conflict(DISABLE_FIRST);
        jdbc.update("DELETE FROM dm_business_domain_rel WHERE tenant_id=:tenant AND business_category_id=:id",
            ModelingSupport.args(principal).addValue("id", id));
        ModelingSupport.retire(jdbc, principal, "dm_business_category", "id=:id", ModelingSupport.of("id", id));
    }

    private record Row(long id, long parentId, String code, String validFlag) {}

    private Row requireRow(Principal principal, long id) {
        try {
            return jdbc.queryForObject("SELECT id, parent_id, code, valid_flag FROM dm_business_category "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                ModelingSupport.args(principal).addValue("id", id),
                (rs, rowNum) -> new Row(rs.getLong("id"), rs.getLong("parent_id"), rs.getString("code"),
                    rs.getString("valid_flag")));
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
    }

    /** Distinct, existing data domains of this tenant; anything else refuses the whole request. */
    private List<Long> requireDomains(Principal principal, List<String> dataDomainIds) {
        Set<Long> ids = new LinkedHashSet<>();
        if (dataDomainIds != null) {
            for (String value : dataDomainIds) ids.add(ModelingSupport.parseId(value));
        }
        if (ids.isEmpty()) return List.of();
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dm_data_domain WHERE tenant_id=:tenant "
            + "AND del_flag='0' AND id IN (:ids)", ModelingSupport.args(principal).addValue("ids", ids), Integer.class);
        if (count == null || count != ids.size()) throw ModelingSupport.bad(DOMAIN_INVALID);
        return new ArrayList<>(ids);
    }

    private void insertDomains(Principal principal, long id, List<Long> domains) {
        MapSqlParameterSource[] batch = domains.stream().map(domain -> ModelingSupport.args(principal)
            .addValue("id", id).addValue("domain", domain)).toArray(MapSqlParameterSource[]::new);
        if (batch.length > 0) {
            jdbc.batchUpdate("INSERT INTO dm_business_domain_rel (tenant_id,business_category_id,data_domain_id,"
                + "create_by,creator_id) VALUES (:tenant,:id,:domain,:actor,:user)", batch);
        }
    }

    /** Every relation of the tenant, grouped by category; names come from the active data domain rows. */
    private Map<Long, List<DataDomainRef>> domainsOf(Principal principal) {
        Map<Long, List<DataDomainRef>> out = new LinkedHashMap<>();
        for (Object[] pair : jdbc.query("SELECT r.business_category_id, r.data_domain_id, d.name, d.eng_name "
            + "FROM dm_business_domain_rel r LEFT JOIN dm_data_domain d "
            + "ON d.tenant_id=r.tenant_id AND d.id=r.data_domain_id AND d.del_flag='0' "
            + "WHERE r.tenant_id=:tenant ORDER BY r.data_domain_id", ModelingSupport.args(principal),
            (rs, rowNum) -> new Object[] {rs.getLong(1), readDomain(rs, 2)})) {
            out.computeIfAbsent((Long) pair[0], key -> new ArrayList<>()).add((DataDomainRef) pair[1]);
        }
        return out;
    }

    private static DataDomainRef readDomain(ResultSet rs, int offset) throws SQLException {
        return new DataDomainRef(Long.toString(rs.getLong(offset)), rs.getString(offset + 1),
            rs.getString(offset + 2));
    }

    private static MapSqlParameterSource values(Principal principal, BusinessCategoryInput input, long owner) {
        return ModelingSupport.args(principal)
            .addValue("name", input.name().trim())
            .addValue("engName", input.engName().trim())
            .addValue("sort", input.sortOrder() == null ? 0 : input.sortOrder())
            .addValue("description", ModelingSupport.blankToNull(input.description()))
            .addValue("owner", owner)
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
    }

    private static BusinessCategory read(ResultSet rs, int rowNum) throws SQLException {
        return new BusinessCategory(Long.toString(rs.getLong("id")), Long.toString(rs.getLong("parent_id")),
            rs.getString("code"), rs.getString("name"), rs.getString("eng_name"), rs.getInt("sort_order"),
            Long.toString(rs.getLong("owner_user_id")), rs.getString("description"), rs.getString("valid_flag"),
            rs.getString("remark"), rs.getString("create_by"), ModelingSupport.instant(rs, "create_time"),
            rs.getString("update_by"), ModelingSupport.instant(rs, "update_time"), new ArrayList<>(),
            new ArrayList<>());
    }
}
