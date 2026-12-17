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
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.Specification;
import tech.wdata.modeling.ModelingModels.SpecificationInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

/** Warehouse-modeling domain: data layers, themes, standards, and logical models. */
@Service
public class ModelingService {
    private static final String LAYER_NOT_FOUND = "数仓分层不存在或无权访问";
    private static final String SPEC_NOT_FOUND = "数仓分层规范不存在";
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
