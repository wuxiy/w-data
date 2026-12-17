package tech.wdata.modeling;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.modeling.ModelingModels.Layer;
import tech.wdata.modeling.ModelingModels.LayerInput;
import tech.wdata.modeling.ModelingModels.LayerQuery;
import tech.wdata.modeling.ModelingModels.LayerTreeGroup;
import tech.wdata.modeling.ModelingModels.LayerTreeItem;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.Specification;
import tech.wdata.modeling.ModelingModels.SpecificationInput;
import tech.wdata.modeling.ModelingModels.ThemeDomain;
import tech.wdata.modeling.ModelingModels.ThemeDomainInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

/** Warehouse-modeling domain: data layers, themes, standards, and logical models. */
@Service
public class ModelingService {
    private static final String LAYER_NOT_FOUND = "数仓分层不存在或无权访问";
    private static final String SPEC_NOT_FOUND = "数仓分层规范不存在";
    private static final String THEME_NOT_FOUND = "主题域不存在或无权访问";
    private static final String THEME_LAYER_MISSING = "所属数仓分层无效";
    private static final Map<String, String> SORTS = Map.of(
        "id,asc", " ORDER BY l.id ASC",
        "id,desc", " ORDER BY l.id DESC",
        "createTime,asc", " ORDER BY l.create_time ASC,l.id ASC",
        "createTime,desc", " ORDER BY l.create_time DESC,l.id DESC",
        "updateTime,asc", " ORDER BY l.update_time ASC,l.id ASC",
        "updateTime,desc", " ORDER BY l.update_time DESC,l.id DESC");
    private static final String SELECT = "SELECT l.id, l.name, l.eng_name, l.category, l.owner_user_id, "
        + "l.description, l.valid_flag, l.remark, l.create_by, l.create_time, l.update_by, l.update_time, "
        + "s.id AS spec_id, s.prefix_name, s.business_eng_name, s.owner_user_id AS spec_owner_user_id, "
        + "s.status AS spec_status, s.description AS spec_description "
        + "FROM dm_data_layer l LEFT JOIN dm_data_layer_specification s "
        + "ON s.tenant_id=l.tenant_id AND s.data_layer_id=l.id AND s.del_flag='0' "
        + "WHERE l.tenant_id=:tenant AND l.del_flag='0'";
    private static final RowMapper<Layer> LAYER = ModelingService::readLayer;

    private final NamedParameterJdbcTemplate jdbc;
    private final IdentityClient identity;

    public ModelingService(NamedParameterJdbcTemplate jdbc, IdentityClient identity) {
        this.jdbc = jdbc;
        this.identity = identity;
    }

    public Page<Layer> list(Principal principal, LayerQuery query) {
        principal.require("dm:dataLayer:list");
        if (query.page() < 1 || query.size() < 1 || query.size() > 100
            || (long) query.page() * query.size() > 1_000_000L
            || (query.name() != null && query.name().length() > 128)
            || (query.category() != null && !query.category().isBlank()
                && !Set.of("1", "2", "3").contains(query.category()))) {
            throw bad("分页或筛选条件无效");
        }
        String sort = SORTS.get(query.sort() == null || query.sort().isBlank() ? "createTime,desc" : query.sort());
        if (sort == null) throw bad("分页或筛选条件无效");
        StringBuilder where = new StringBuilder();
        MapSqlParameterSource values = args(principal);
        if (query.name() != null && !query.name().isBlank()) {
            where.append(" AND l.name LIKE :name");
            values.addValue("name", "%" + escapeLike(query.name().trim()) + "%");
        }
        if (query.category() != null && !query.category().isBlank()) {
            where.append(" AND l.category = :category");
            values.addValue("category", query.category());
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM dm_data_layer l WHERE l.tenant_id=:tenant "
            + "AND l.del_flag='0'" + where, values, Long.class);
        values.addValue("limit", query.size()).addValue("offset", (long) (query.page() - 1) * query.size());
        List<Layer> rows = jdbc.query(SELECT + where + sort + " LIMIT :limit OFFSET :offset", values, LAYER);
        return new Page<>(rows, total == null ? 0 : total);
    }

    @Transactional
    public long create(Principal principal, LayerInput input) {
        principal.require("dm:dataLayer:add");
        long owner = ownerOf(principal, input.ownerUserId());
        MapSqlParameterSource values = args(principal)
            .addValue("name", input.name().trim())
            .addValue("engName", input.engName().trim())
            .addValue("category", input.category())
            .addValue("owner", owner)
            .addValue("description", blankToNull(input.description()))
            .addValue("remark", blankToNull(input.remark()));
        try {
            Long id = jdbc.queryForObject("INSERT INTO dm_data_layer (tenant_id,name,eng_name,owner_user_id,"
                + "category,description,valid_flag,remark,create_by,creator_id,update_by,updater_id) VALUES "
                + "(:tenant,:name,:engName,:owner,:category,:description,'1',:remark,:actor,:user,:actor,:user) "
                + "RETURNING id", values, Long.class);
            if (id == null) throw new IllegalStateException("Layer insert returned no id");
            // A new layer brings out its default naming specification in the same transaction:
            // owner inherited from the layer, status on, prefix and abbreviation to be filled in.
            jdbc.update("INSERT INTO dm_data_layer_specification (tenant_id,data_layer_id,prefix_name,"
                + "business_eng_name,owner_user_id,status,create_by,creator_id,update_by,updater_id) VALUES "
                + "(:tenant,:layer,'','',:owner,'1',:actor,:user,:actor,:user)",
                args(principal).addValue("layer", id).addValue("owner", owner));
            return id;
        } catch (DataIntegrityViolationException ex) {
            throw conflict("已存在同名数仓分层，请修改名称");
        }
    }

    @Transactional
    public void update(Principal principal, long id, LayerInput input) {
        principal.require("dm:dataLayer:edit");
        long owner = ownerOf(principal, input.ownerUserId());
        MapSqlParameterSource values = args(principal)
            .addValue("id", id)
            .addValue("name", input.name().trim())
            .addValue("engName", input.engName().trim())
            .addValue("category", input.category())
            .addValue("owner", owner)
            .addValue("description", blankToNull(input.description()))
            .addValue("remark", blankToNull(input.remark()));
        try {
            int updated = jdbc.update("UPDATE dm_data_layer SET name=:name, eng_name=:engName, "
                + "category=:category, owner_user_id=:owner, description=:description, remark=:remark, "
                + "update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", values);
            if (updated != 1) throw notFound(LAYER_NOT_FOUND);
        } catch (DataIntegrityViolationException ex) {
            throw conflict("已存在同名数仓分层，请修改名称");
        }
    }

    public void changeStatus(Principal principal, long id, String validFlag) {
        principal.require("dm:dataLayer:edit");
        String current;
        try {
            current = jdbc.queryForObject("SELECT valid_flag FROM dm_data_layer "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                args(principal).addValue("id", id), String.class);
        } catch (EmptyResultDataAccessException ex) {
            throw notFound(LAYER_NOT_FOUND);
        }
        if (current.equals(validFlag)) return;
        jdbc.update("UPDATE dm_data_layer SET valid_flag=:valid,update_by=:actor,updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            args(principal).addValue("id", id).addValue("valid", validFlag));
    }

    public Specification specification(Principal principal, long layerId) {
        principal.require("dm:dataLayer:query");
        requireLayer(principal, layerId);
        Specification spec = jdbc.query("SELECT id, data_layer_id, prefix_name, business_eng_name, "
            + "owner_user_id, status, description FROM dm_data_layer_specification "
            + "WHERE tenant_id=:tenant AND data_layer_id=:layer AND del_flag='0'",
            args(principal).addValue("layer", layerId), ModelingService::readSpecification)
            .stream().findFirst().orElse(null);
        if (spec == null) throw notFound(SPEC_NOT_FOUND);
        return spec;
    }

    @Transactional
    public void updateSpecification(Principal principal, long layerId, SpecificationInput input) {
        principal.require("dm:dataLayer:edit");
        requireLayer(principal, layerId);
        long owner = ownerOf(principal, input.ownerUserId());
        int updated = jdbc.update("UPDATE dm_data_layer_specification SET prefix_name=:prefix, "
            + "business_eng_name=:business, owner_user_id=:owner, status=:status, description=:description, "
            + "update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
            + "WHERE tenant_id=:tenant AND data_layer_id=:layer AND del_flag='0'",
            args(principal)
                .addValue("layer", layerId)
                .addValue("prefix", input.prefixName().trim())
                .addValue("business", input.businessEngName().trim())
                .addValue("owner", owner)
                .addValue("status", input.status())
                .addValue("description", blankToNull(input.description())));
        if (updated != 1) throw notFound(SPEC_NOT_FOUND);
    }

    /** Layer tree grouped by the three fixed categories, for pickers on modeling forms. */
    public List<LayerTreeGroup> layerTree(Principal principal) {
        principal.require("dm:dataLayer:list");
        record Row(String category, LayerTreeItem item) {}
        List<Row> rows = jdbc.query("SELECT category, id, name, eng_name, valid_flag FROM dm_data_layer "
            + "WHERE tenant_id=:tenant AND del_flag='0' ORDER BY category, create_time, id",
            args(principal), (rs, rowNum) -> new Row(rs.getString("category"), new LayerTreeItem(
                Long.toString(rs.getLong("id")), rs.getString("name"), rs.getString("eng_name"),
                rs.getString("valid_flag"))));
        List<LayerTreeGroup> groups = new java.util.ArrayList<>();
        Map<String, List<LayerTreeItem>> byCategory = new java.util.LinkedHashMap<>();
        for (Row row : rows) {
            byCategory.computeIfAbsent(row.category(), key -> new java.util.ArrayList<>()).add(row.item());
        }
        for (String category : List.of("1", "2", "3")) {
            groups.add(new LayerTreeGroup(category, categoryLabel(category),
                byCategory.getOrDefault(category, List.of())));
        }
        return groups;
    }

    private static String categoryLabel(String category) {
        return switch (category) {
            case "1" -> "贴源层";
            case "2" -> "公共层";
            default -> "应用层";
        };
    }

    public List<ThemeDomain> themeTree(Principal principal) {
        principal.require("dm:themeDomain:list");
        List<ThemeDomain> rows = jdbc.query(THEME_SELECT + " ORDER BY t.code", args(principal),
            THEME_MAPPER);
        Map<Long, ThemeDomain> byId = new java.util.LinkedHashMap<>();
        for (ThemeDomain row : rows) {
            byId.put(Long.parseLong(row.id()), row);
        }
        List<ThemeDomain> roots = new java.util.ArrayList<>();
        for (ThemeDomain row : rows) {
            long parent = Long.parseLong(row.parentId());
            ThemeDomain parentRow = byId.get(parent);
            if (parentRow == null || parent == 0) {
                roots.add(row);
            } else {
                parentRow.children().add(row);
            }
        }
        return roots;
    }

    @Transactional
    public long createTheme(Principal principal, ThemeDomainInput input) {
        principal.require("dm:themeDomain:add");
        long parent = parseId(input.parentId());
        long layerId = parseId(input.dataLayerId());
        if (parent != 0) requireTheme(principal, parent);
        requireLayerRow(principal, layerId);
        long owner = ownerOf(principal, input.ownerUserId());
        String code = nextThemeCode(principal, parent);
        try {
            Long id = jdbc.queryForObject("INSERT INTO dm_theme_domain (tenant_id,code,name,eng_name,parent_id,"
                + "owner_user_id,data_layer_id,description,valid_flag,remark,create_by,creator_id,update_by,updater_id) "
                + "VALUES (:tenant,:code,:name,:engName,:parent,:owner,:layer,:description,'1',:remark,"
                + ":actor,:user,:actor,:user) RETURNING id",
                args(principal)
                    .addValue("code", code)
                    .addValue("name", input.name().trim())
                    .addValue("engName", input.engName().trim())
                    .addValue("parent", parent)
                    .addValue("owner", owner)
                    .addValue("layer", layerId)
                    .addValue("description", blankToNull(input.description()))
                    .addValue("remark", blankToNull(input.remark())), Long.class);
            if (id == null) throw new IllegalStateException("Theme insert returned no id");
            return id;
        } catch (DataIntegrityViolationException ex) {
            // Two concurrent creates under one parent can derive the same sibling code.
            throw conflict("主题域编码生成冲突，请重试");
        }
    }

    @Transactional
    public void updateTheme(Principal principal, long id, ThemeDomainInput input) {
        principal.require("dm:themeDomain:edit");
        ThemeDomainRow previous = requireTheme(principal, id);
        long parent = parseId(input.parentId());
        long layerId = parseId(input.dataLayerId());
        if (parent != 0) requireTheme(principal, parent);
        requireLayerRow(principal, layerId);
        long owner = ownerOf(principal, input.ownerUserId());
        if (parent == id || isDescendant(principal, id, parent)) {
            throw conflict("上级主题域不能选择自身或其后代");
        }
        String code = previous.code;
        if (parent != previous.parentId) {
            code = nextThemeCode(principal, parent);
        }
        try {
            int updated = jdbc.update("UPDATE dm_theme_domain SET code=:code, name=:name, eng_name=:engName, "
                + "parent_id=:parent, owner_user_id=:owner, data_layer_id=:layer, description=:description, "
                + "remark=:remark, update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                args(principal)
                    .addValue("id", id)
                    .addValue("code", code)
                    .addValue("name", input.name().trim())
                    .addValue("engName", input.engName().trim())
                    .addValue("parent", parent)
                    .addValue("owner", owner)
                    .addValue("layer", layerId)
                    .addValue("description", blankToNull(input.description()))
                    .addValue("remark", blankToNull(input.remark())));
            if (updated != 1) throw notFound(THEME_NOT_FOUND);
            if (!code.equals(previous.code)) {
                renameSubtree(principal, id, code);
            }
        } catch (DataIntegrityViolationException ex) {
            throw conflict("主题域编码生成冲突，请重试");
        }
    }

    public void changeThemeStatus(Principal principal, long id, String validFlag) {
        principal.require("dm:themeDomain:edit");
        ThemeDomainRow current = requireTheme(principal, id);
        if (current.validFlag.equals(validFlag)) return;
        if ("1".equals(validFlag) && current.parentId != 0) {
            ThemeDomainRow parent = findTheme(principal, current.parentId);
            if (parent != null && "0".equals(parent.validFlag)) {
                throw conflict("上级主题域未启用，请先启用上级");
            }
        }
        jdbc.update("UPDATE dm_theme_domain SET valid_flag=:valid,update_by=:actor,updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            args(principal).addValue("id", id).addValue("valid", validFlag));
        if ("0".equals(validFlag)) {
            // Disabling cascades to every descendant; codes are prefixes of the node's code.
            jdbc.update("UPDATE dm_theme_domain SET valid_flag='0',update_by=:actor,updater_id=:user, "
                + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND del_flag='0' "
                + "AND id<>:id AND code LIKE :prefix",
                args(principal).addValue("id", id).addValue("prefix", current.code + "%"));
        }
    }

    private record ThemeDomainRow(long id, long parentId, String code, String validFlag) {}

    private static final String THEME_SELECT = "SELECT t.id, t.parent_id, t.code, t.name, t.eng_name, "
        + "t.data_layer_id, l.name AS data_layer_name, t.owner_user_id, t.description, t.valid_flag, "
        + "t.remark, t.create_by, t.create_time, t.update_by, t.update_time "
        + "FROM dm_theme_domain t LEFT JOIN dm_data_layer l "
        + "ON l.tenant_id=t.tenant_id AND l.id=t.data_layer_id AND l.del_flag='0' "
        + "WHERE t.tenant_id=:tenant AND t.del_flag='0'";
    private static final RowMapper<ThemeDomain> THEME_MAPPER = ModelingService::readTheme;

    private static ThemeDomain readTheme(ResultSet rs, int rowNum) throws SQLException {
        String dataLayerId = Long.toString(rs.getLong("data_layer_id"));
        return new ThemeDomain(Long.toString(rs.getLong("id")), Long.toString(rs.getLong("parent_id")),
            rs.getString("code"), rs.getString("name"), rs.getString("eng_name"), dataLayerId,
            rs.getString("data_layer_name"), Long.toString(rs.getLong("owner_user_id")),
            rs.getString("description"), rs.getString("valid_flag"), rs.getString("remark"),
            rs.getString("create_by"), instant(rs, "create_time"), rs.getString("update_by"),
            instant(rs, "update_time"), new java.util.ArrayList<>());
    }

    private ThemeDomainRow requireTheme(Principal principal, long id) {
        ThemeDomainRow row = findTheme(principal, id);
        if (row == null) throw notFound(THEME_NOT_FOUND);
        return row;
    }

    private ThemeDomainRow findTheme(Principal principal, long id) {
        try {
            return jdbc.queryForObject("SELECT id, parent_id, code, valid_flag FROM dm_theme_domain "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                args(principal).addValue("id", id),
                (rs, rowNum) -> new ThemeDomainRow(rs.getLong("id"), rs.getLong("parent_id"),
                    rs.getString("code"), rs.getString("valid_flag")));
        } catch (EmptyResultDataAccessException ex) {
            return null;
        }
    }

    private void requireLayerRow(Principal principal, long layerId) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dm_data_layer "
            + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            args(principal).addValue("id", layerId), Integer.class);
        if (count == null || count != 1) throw bad(THEME_LAYER_MISSING);
    }

    private boolean isDescendant(Principal principal, long ancestorId, long candidateId) {
        // Walk up from the candidate; a cycle-safe bound keeps pathological data from looping forever.
        long current = candidateId;
        for (int depth = 0; depth < 64 && current != 0; depth++) {
            ThemeDomainRow row = findTheme(principal, current);
            if (row == null) return false;
            if (row.parentId == ancestorId) return true;
            current = row.parentId;
        }
        return false;
    }

    /** qData's YouBian hierarchical code: root "A01", child appends "A01", siblings increment, Z99 spills. */
    private String nextThemeCode(Principal principal, long parentId) {
        List<String> codes = jdbc.queryForList("SELECT code FROM dm_theme_domain "
            + "WHERE tenant_id=:tenant AND parent_id=:parent AND del_flag='0' AND code <> '' "
            + "ORDER BY code DESC LIMIT 1", args(principal).addValue("parent", parentId), String.class);
        String last = codes.isEmpty() ? null : codes.get(0);
        if (last != null) return nextSiblingCode(last);
        if (parentId == 0) return "A01";
        ThemeDomainRow parent = findTheme(principal, parentId);
        if (parent == null) throw bad(THEME_NOT_FOUND);
        return parent.code + "A01";
    }

    private static String nextSiblingCode(String code) {
        String prefix = code.substring(0, code.length() - 3);
        char letter = code.charAt(code.length() - 3);
        int number = Integer.parseInt(code.substring(code.length() - 2));
        if (number == 99) {
            if (letter == 'Z') return code + "A01";
            return prefix + (char) (letter + 1) + "01";
        }
        return prefix + letter + String.format("%02d", number + 1);
    }

    /** After a parent change the subtree codes are rebuilt level by level, order kept by id. */
    private void renameSubtree(Principal principal, long parentId, String parentCode) {
        List<Long> childIds = jdbc.queryForList("SELECT id FROM dm_theme_domain "
            + "WHERE tenant_id=:tenant AND parent_id=:parent AND del_flag='0' ORDER BY id",
            args(principal).addValue("parent", parentId), Long.class);
        String previous = null;
        for (Long childId : childIds) {
            String childCode = previous == null ? parentCode + "A01" : nextSiblingCode(previous);
            jdbc.update("UPDATE dm_theme_domain SET code=:code, update_by=:actor, updater_id=:user, "
                + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                args(principal).addValue("id", childId).addValue("code", childCode));
            renameSubtree(principal, childId, childCode);
            previous = childCode;
        }
    }

    private static long parseId(String value) {
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException ex) {
            throw bad("表单字段无效，请检查后重试");
        }
    }

    private void requireLayer(Principal principal, long id) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dm_data_layer "
            + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            args(principal).addValue("id", id), Integer.class);
        if (count == null || count != 1) throw notFound(LAYER_NOT_FOUND);
    }

    private static Specification readSpecification(ResultSet rs, int rowNum) throws SQLException {
        return new Specification(Long.toString(rs.getLong("id")), Long.toString(rs.getLong("data_layer_id")),
            rs.getString("prefix_name"), rs.getString("business_eng_name"),
            Long.toString(rs.getLong("owner_user_id")), rs.getString("status"), rs.getString("description"));
    }

    private static Layer readLayer(ResultSet rs, int rowNum) throws SQLException {
        String id = Long.toString(rs.getLong("id"));
        long specId = rs.getLong("spec_id");
        boolean hasSpec = !rs.wasNull();
        Specification specification = hasSpec ? new Specification(Long.toString(specId), id,
            rs.getString("prefix_name"), rs.getString("business_eng_name"),
            Long.toString(rs.getLong("spec_owner_user_id")), rs.getString("spec_status"),
            rs.getString("spec_description")) : null;
        return new Layer(id, rs.getString("name"), rs.getString("eng_name"), rs.getString("category"),
            Long.toString(rs.getLong("owner_user_id")), rs.getString("description"),
            rs.getString("valid_flag"), rs.getString("remark"), rs.getString("create_by"),
            instant(rs, "create_time"), rs.getString("update_by"), instant(rs, "update_time"), specification);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }

    private long ownerOf(Principal principal, String ownerUserId) {
        long owner;
        try {
            owner = Long.parseLong(ownerUserId);
        } catch (NumberFormatException ex) {
            throw bad("表单字段无效，请检查后重试");
        }
        identity.getUser(principal, owner);
        return owner;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private static MapSqlParameterSource args(Principal principal) {
        return new MapSqlParameterSource("tenant", principal.tenantId()).addValue("user", principal.userId())
            .addValue("actor", principal.username());
    }

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private static ResponseStatusException notFound(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
