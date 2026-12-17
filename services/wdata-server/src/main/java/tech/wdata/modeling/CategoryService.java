package tech.wdata.modeling;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.wdata.modeling.ModelingModels.Category;
import tech.wdata.modeling.ModelingModels.CategoryInput;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient.Principal;

/**
 * A simple category tree owned by the modeling domain. Data elements, models and standards refer to a
 * category by its code; the tree itself carries only code, name, parent, order and status.
 */
@Service
public class CategoryService {
    static final String NOT_FOUND = "类目不存在或无权访问";
    private static final String DUPLICATE = "已存在相同编码的类目，请修改编码";
    private static final String CYCLE = "上级类目不能选择自身或其后代";
    private static final String CODE_IMMUTABLE = "类目编码创建后不可修改";
    private static final String SELECT = "SELECT c.id, c.code, c.name, c.parent_id, c.sort_order, c.description, "
        + "c.valid_flag, c.remark, c.create_by, c.create_time, c.update_by, c.update_time "
        + "FROM dm_category c WHERE c.tenant_id=:tenant AND c.del_flag='0' ORDER BY c.sort_order, c.code, c.id";

    private final NamedParameterJdbcTemplate jdbc;

    public CategoryService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Category> tree(Principal principal) {
        principal.require("dm:category:list");
        List<Category> rows = jdbc.query(SELECT, ModelingSupport.args(principal), CategoryService::read);
        Map<Long, Category> byId = new LinkedHashMap<>();
        for (Category row : rows) byId.put(Long.parseLong(row.id()), row);
        List<Category> roots = new ArrayList<>();
        for (Category row : rows) {
            Category parent = byId.get(Long.parseLong(row.parentId()));
            if (parent == null) roots.add(row);
            else parent.children().add(row);
        }
        return roots;
    }

    @Transactional
    public long create(Principal principal, CategoryInput input) {
        principal.require("dm:category:add");
        long parent = ModelingSupport.parseId(input.parentId());
        if (parent != 0) requireRow(principal, parent);
        try {
            Long id = jdbc.queryForObject("INSERT INTO dm_category (tenant_id,code,name,parent_id,sort_order,"
                + "description,valid_flag,remark,create_by,creator_id,update_by,updater_id) VALUES "
                + "(:tenant,:code,:name,:parent,:sort,:description,'1',:remark,:actor,:user,:actor,:user) "
                + "RETURNING id", values(principal, input, parent), Long.class);
            if (id == null) throw new IllegalStateException("Category insert returned no id");
            return id;
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(DUPLICATE);
        }
    }

    @Transactional
    public void update(Principal principal, long id, CategoryInput input) {
        principal.require("dm:category:edit");
        requireRow(principal, id);
        long parent = ModelingSupport.parseId(input.parentId());
        if (parent != 0) requireRow(principal, parent);
        if (parent == id || isDescendant(principal, id, parent)) throw ModelingSupport.conflict(CYCLE);
        // Data elements, models and standards refer to a category by its code, so the code never changes.
        if (!input.code().trim().equals(codeOf(principal, id))) throw ModelingSupport.conflict(CODE_IMMUTABLE);
        try {
            int updated = jdbc.update("UPDATE dm_category SET name=:name, parent_id=:parent, "
                + "sort_order=:sort, description=:description, remark=:remark, "
                + "update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", values(principal, input, parent).addValue("id", id));
            if (updated != 1) throw ModelingSupport.notFound(NOT_FOUND);
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(DUPLICATE);
        }
    }

    public void changeStatus(Principal principal, long id, StatusInput input) {
        principal.require("dm:category:edit");
        String current;
        try {
            current = jdbc.queryForObject("SELECT valid_flag FROM dm_category WHERE tenant_id=:tenant "
                + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id), String.class);
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
        if (current.equals(input.validFlag())) return;
        jdbc.update("UPDATE dm_category SET valid_flag=:valid,update_by=:actor,updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            ModelingSupport.args(principal).addValue("id", id).addValue("valid", input.validFlag()));
    }

    /** Walks up from the candidate with a cycle-safe bound; a missing row ends the walk. */
    private boolean isDescendant(Principal principal, long ancestorId, long candidateId) {
        long current = candidateId;
        for (int depth = 0; depth < 64 && current != 0; depth++) {
            List<Long> parents = jdbc.queryForList("SELECT parent_id FROM dm_category WHERE tenant_id=:tenant "
                + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", current), Long.class);
            if (parents.isEmpty()) return false;
            long parent = parents.get(0);
            if (parent == ancestorId) return true;
            current = parent;
        }
        return false;
    }

    /** Logical delete; refused while the category has children or data elements, standards or models sit in it. */
    @Transactional
    public void delete(Principal principal, long id) {
        principal.require("dm:category:remove");
        String code = codeOf(principal, id);
        long references = ModelingSupport.active(jdbc, principal, "dm_category", "c", "c.parent_id=:id", ModelingSupport.of("id", id))
            + ModelingSupport.active(jdbc, principal, "dp_data_elem", "e", "e.cat_code=:code", ModelingSupport.of("code", code))
            + ModelingSupport.active(jdbc, principal, "dp_document", "d", "d.cat_code=:code", ModelingSupport.of("code", code))
            + ModelingSupport.active(jdbc, principal, "dp_model", "m", "m.cat_code=:code", ModelingSupport.of("code", code));
        if (references > 0) throw ModelingSupport.conflict("类目有下级，或被数据元、标准、模型引用，不能删除");
        ModelingSupport.retire(jdbc, principal, "dm_category", "id=:id", ModelingSupport.of("id", id));
    }

    private String codeOf(Principal principal, long id) {
        try {
            return jdbc.queryForObject("SELECT code FROM dm_category WHERE tenant_id=:tenant AND id=:id "
                + "AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id), String.class);
        } catch (org.springframework.dao.EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
    }

    private void requireRow(Principal principal, long id) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dm_category WHERE tenant_id=:tenant "
            + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id), Integer.class);
        if (count == null || count != 1) throw ModelingSupport.notFound(NOT_FOUND);
    }

    private static MapSqlParameterSource values(Principal principal, CategoryInput input, long parent) {
        return ModelingSupport.args(principal)
            .addValue("code", input.code().trim())
            .addValue("name", input.name().trim())
            .addValue("parent", parent)
            .addValue("sort", input.sortOrder() == null ? 0 : input.sortOrder())
            .addValue("description", ModelingSupport.blankToNull(input.description()))
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
    }

    private static Category read(ResultSet rs, int rowNum) throws SQLException {
        return new Category(Long.toString(rs.getLong("id")), Long.toString(rs.getLong("parent_id")),
            rs.getString("code"), rs.getString("name"), rs.getInt("sort_order"), rs.getString("description"),
            rs.getString("valid_flag"), rs.getString("remark"), rs.getString("create_by"),
            ModelingSupport.instant(rs, "create_time"), rs.getString("update_by"),
            ModelingSupport.instant(rs, "update_time"), new ArrayList<>());
    }

}
