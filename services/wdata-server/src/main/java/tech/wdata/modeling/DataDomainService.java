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
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.modeling.ModelingModels.DataDomain;
import tech.wdata.modeling.ModelingModels.DataDomainInput;
import tech.wdata.modeling.ModelingModels.DataDomainQuery;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

/** Data domains (qData dm_data_domain): a flat, tenant-scoped list of named domains with an owner. */
@Service
public class DataDomainService {
    static final String NOT_FOUND = "数据分域不存在或无权访问";
    private static final String DUPLICATE = "已存在同名数据分域，请修改名称";
    private static final Map<String, String> SORTS = Map.of(
        "id,asc", " ORDER BY d.id ASC",
        "id,desc", " ORDER BY d.id DESC",
        "createTime,asc", " ORDER BY d.create_time ASC,d.id ASC",
        "createTime,desc", " ORDER BY d.create_time DESC,d.id DESC",
        "updateTime,asc", " ORDER BY d.update_time ASC,d.id ASC",
        "updateTime,desc", " ORDER BY d.update_time DESC,d.id DESC");
    private static final String SELECT = "SELECT d.id, d.name, d.eng_name, d.owner_user_id, d.description, "
        + "d.valid_flag, d.remark, d.create_by, d.create_time, d.update_by, d.update_time "
        + "FROM dm_data_domain d WHERE d.tenant_id=:tenant AND d.del_flag='0'";

    private final NamedParameterJdbcTemplate jdbc;
    private final IdentityClient identity;

    public DataDomainService(NamedParameterJdbcTemplate jdbc, IdentityClient identity) {
        this.jdbc = jdbc;
        this.identity = identity;
    }

    public Page<DataDomain> list(Principal principal, DataDomainQuery query) {
        principal.require("dm:dataDomain:list");
        if (query.page() < 1 || query.size() < 1 || query.size() > 100
            || (long) query.page() * query.size() > 1_000_000L
            || over(query.name(), 64) || over(query.engName(), 32)) {
            throw ModelingSupport.bad("分页或筛选条件无效");
        }
        String sort = SORTS.get(query.sort() == null || query.sort().isBlank() ? "createTime,desc" : query.sort());
        if (sort == null) throw ModelingSupport.bad("分页或筛选条件无效");
        StringBuilder where = new StringBuilder();
        MapSqlParameterSource values = ModelingSupport.args(principal);
        if (notBlank(query.name())) {
            where.append(" AND d.name LIKE :name");
            values.addValue("name", "%" + ModelingSupport.escapeLike(query.name().trim()) + "%");
        }
        if (notBlank(query.engName())) {
            where.append(" AND d.eng_name = :engName");
            values.addValue("engName", query.engName().trim());
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM dm_data_domain d WHERE d.tenant_id=:tenant "
            + "AND d.del_flag='0'" + where, values, Long.class);
        values.addValue("limit", query.size()).addValue("offset", (long) (query.page() - 1) * query.size());
        List<DataDomain> rows = jdbc.query(SELECT + where + sort + " LIMIT :limit OFFSET :offset", values,
            DataDomainService::read);
        return new Page<>(rows, total == null ? 0 : total);
    }

    @Transactional
    public long create(Principal principal, DataDomainInput input) {
        principal.require("dm:dataDomain:add");
        long owner = ModelingSupport.ownerOf(identity, principal, input.ownerUserId());
        try {
            Long id = jdbc.queryForObject("INSERT INTO dm_data_domain (tenant_id,name,eng_name,owner_user_id,"
                + "description,valid_flag,remark,create_by,creator_id,update_by,updater_id) VALUES "
                + "(:tenant,:name,:engName,:owner,:description,'1',:remark,:actor,:user,:actor,:user) "
                + "RETURNING id", values(principal, input, owner), Long.class);
            if (id == null) throw new IllegalStateException("Data domain insert returned no id");
            return id;
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(DUPLICATE);
        }
    }

    @Transactional
    public void update(Principal principal, long id, DataDomainInput input) {
        principal.require("dm:dataDomain:edit");
        long owner = ModelingSupport.ownerOf(identity, principal, input.ownerUserId());
        try {
            int updated = jdbc.update("UPDATE dm_data_domain SET name=:name, eng_name=:engName, "
                + "owner_user_id=:owner, description=:description, remark=:remark, "
                + "update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                values(principal, input, owner).addValue("id", id));
            if (updated != 1) throw ModelingSupport.notFound(NOT_FOUND);
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(DUPLICATE);
        }
    }

    public void changeStatus(Principal principal, long id, StatusInput input) {
        principal.require("dm:dataDomain:edit");
        String current;
        try {
            current = jdbc.queryForObject("SELECT valid_flag FROM dm_data_domain WHERE tenant_id=:tenant "
                + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id), String.class);
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
        if (current.equals(input.validFlag())) return;
        jdbc.update("UPDATE dm_data_domain SET valid_flag=:valid,update_by=:actor,updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            ModelingSupport.args(principal).addValue("id", id).addValue("valid", input.validFlag()));
    }

    /** Logical delete; refused while business categories relate to it or a model sits in it. */
    @Transactional
    public void delete(Principal principal, long id) {
        principal.require("dm:dataDomain:remove");
        if (ModelingSupport.active(jdbc, principal, "dm_data_domain", "d", "d.id=:id", ModelingSupport.of("id", id)) != 1) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
        // The relation table holds links, not records: it has no delete flag to honour.
        Long links = jdbc.queryForObject("SELECT count(*) FROM dm_business_domain_rel r WHERE r.tenant_id=:tenant "
            + "AND r.data_domain_id=:id", ModelingSupport.args(principal).addValue("id", id), Long.class);
        long references = (links == null ? 0 : links)
            + ModelingSupport.active(jdbc, principal, "dp_model", "m", "m.data_domain_id=:id", ModelingSupport.of("id", id));
        if (references > 0) throw ModelingSupport.conflict("数据分域被业务分类关联或被模型引用，不能删除");
        ModelingSupport.retire(jdbc, principal, "dm_data_domain", "id=:id", ModelingSupport.of("id", id));
    }

    private static MapSqlParameterSource values(Principal principal, DataDomainInput input, long owner) {
        return ModelingSupport.args(principal)
            .addValue("name", input.name().trim())
            .addValue("engName", input.engName().trim())
            .addValue("owner", owner)
            .addValue("description", ModelingSupport.blankToNull(input.description()))
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
    }

    private static DataDomain read(ResultSet rs, int rowNum) throws SQLException {
        return new DataDomain(Long.toString(rs.getLong("id")), rs.getString("name"), rs.getString("eng_name"),
            Long.toString(rs.getLong("owner_user_id")), rs.getString("description"), rs.getString("valid_flag"),
            rs.getString("remark"), rs.getString("create_by"), ModelingSupport.instant(rs, "create_time"),
            rs.getString("update_by"), ModelingSupport.instant(rs, "update_time"));
    }

    private static boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }

    private static boolean over(String value, int max) {
        return value != null && value.length() > max;
    }
}
