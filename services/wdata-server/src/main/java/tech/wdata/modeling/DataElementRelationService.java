package tech.wdata.modeling;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.modeling.ModelingModels.AssetRel;
import tech.wdata.modeling.ModelingModels.AssetRelInput;
import tech.wdata.modeling.ModelingModels.RuleRel;
import tech.wdata.modeling.ModelingModels.RuleRelInput;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The rule relations and the asset relations of a data element or code table (qData dp_data_elem_rule_rel
 * and dp_data_elem_asset_rel, maintained through qData's hidden-menu pages). Reading needs the element's
 * query permission and writing its edit permission.
 *
 * A rule relation is registered by rule code with a snapshot of what was registered: the rule itself
 * belongs to the rule domain and is not linked by a foreign key. An asset relation is one discovered
 * column; the datasource domain decides whether the caller may discover it in the project named by the
 * request, by the same rule as the datasource page's metadata discovery.
 */
@Service
public class DataElementRelationService {
    static final String RULE_NOT_FOUND = "规则关联不存在或无权访问";
    static final String ASSET_NOT_FOUND = "资产关联不存在或无权访问";
    private static final String RULE_TAKEN = "该规则已关联到这个数据元";
    private static final String ASSET_TAKEN = "该字段已关联到这个数据元";
    private static final RowMapper<RuleRel> RULE = DataElementRelationService::readRule;
    private static final RowMapper<AssetRel> ASSET = DataElementRelationService::readAsset;
    private static final String RULE_COLUMNS = "SELECT id, data_element_id, type, rule_code, rule_name, status, "
        + "dimension_type, rule_description, err_description, suggestion, where_clause, rule_type, remark, "
        + "create_by, create_time, update_by, update_time FROM dp_data_elem_rule_rel "
        + "WHERE tenant_id=:tenant AND data_element_id=:element AND del_flag='0'";
    private static final String ASSET_COLUMNS = "SELECT id, data_element_id, datasource_id, datasource_name, "
        + "datasource_type, table_name, column_name, column_type, remark, create_by, create_time "
        + "FROM dp_data_elem_asset_rel WHERE tenant_id=:tenant AND data_element_id=:element AND del_flag='0'";

    private final NamedParameterJdbcTemplate jdbc;
    private final DatasourceService datasources;
    private final TransactionTemplate transactions;

    public DataElementRelationService(NamedParameterJdbcTemplate jdbc, DatasourceService datasources,
        TransactionTemplate transactions) {
        this.jdbc = jdbc;
        this.datasources = datasources;
        this.transactions = transactions;
    }

    public List<RuleRel> rules(Principal principal, long elementId) {
        principal.require("dp:dataElem:query");
        requireElement(principal, elementId);
        return jdbc.query(RULE_COLUMNS + " ORDER BY type, rule_code", args(principal, elementId), RULE);
    }

    public List<DatasourceService.Discoverable> discoverable(Principal principal, long elementId,
        long projectId) {
        principal.require("dp:dataElem:edit");
        requireElement(principal, elementId);
        return datasources.discoverable(principal, projectId);
    }

    public List<AssetRel> assets(Principal principal, long elementId) {
        principal.require("dp:dataElem:query");
        requireElement(principal, elementId);
        return jdbc.query(ASSET_COLUMNS + " ORDER BY datasource_name, table_name, column_name",
            args(principal, elementId), ASSET);
    }

    @Transactional
    public long addRule(Principal principal, long elementId, RuleRelInput input) {
        principal.require("dp:dataElem:edit");
        requireElement(principal, elementId);
        try {
            Long id = jdbc.queryForObject("INSERT INTO dp_data_elem_rule_rel (tenant_id,data_element_id,type,"
                + "rule_code,rule_name,status,dimension_type,rule_description,err_description,suggestion,"
                + "where_clause,rule_type,remark,create_by,creator_id,update_by,updater_id) VALUES "
                + "(:tenant,:element,:type,:code,:name,:status,:dimension,:description,:err,:suggestion,"
                + ":whereClause,:ruleType,:remark,:actor,:user,:actor,:user) RETURNING id",
                ruleArgs(principal, elementId, input), Long.class);
            if (id == null) throw new IllegalStateException("Rule relation insert returned no id");
            return id;
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(RULE_TAKEN);
        }
    }

    @Transactional
    public void updateRule(Principal principal, long elementId, long relId, RuleRelInput input) {
        principal.require("dp:dataElem:edit");
        requireElement(principal, elementId);
        try {
            int updated = jdbc.update("UPDATE dp_data_elem_rule_rel SET type=:type, rule_code=:code, "
                + "rule_name=:name, status=:status, dimension_type=:dimension, rule_description=:description, "
                + "err_description=:err, suggestion=:suggestion, where_clause=:whereClause, rule_type=:ruleType, "
                + "remark=:remark, update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND data_element_id=:element AND id=:rel AND del_flag='0'",
                ruleArgs(principal, elementId, input).addValue("rel", relId));
            if (updated != 1) throw ModelingSupport.notFound(RULE_NOT_FOUND);
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(RULE_TAKEN);
        }
    }

    @Transactional
    public void deleteRule(Principal principal, long elementId, long relId) {
        principal.require("dp:dataElem:edit");
        requireElement(principal, elementId);
        int updated = jdbc.update("UPDATE dp_data_elem_rule_rel SET del_flag='1',update_by=:actor,"
            + "updater_id=:user, update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant "
            + "AND data_element_id=:element AND id=:rel AND del_flag='0'", args(principal, elementId).addValue("rel", relId));
        if (updated != 1) throw ModelingSupport.notFound(RULE_NOT_FOUND);
    }

    /** Not one transaction on purpose: the discovery contacts the target database and runs first. */
    public long addAsset(Principal principal, long elementId, AssetRelInput input) {
        principal.require("dp:dataElem:edit");
        requireElement(principal, elementId);
        String table = input.tableName().trim();
        String column = input.columnName().trim();
        long datasourceId = ModelingSupport.parseId(input.datasourceId());
        DatasourceService.DiscoveredColumn found = datasources.discoverColumn(principal, input.projectId(),
            datasourceId, table, column);
        MapSqlParameterSource values = args(principal, elementId)
            .addValue("datasource", datasourceId)
            .addValue("datasourceName", found.datasourceName())
            .addValue("datasourceType", found.datasourceType())
            .addValue("table", table)
            .addValue("column", column)
            .addValue("columnType", found.columnType())
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
        return transactions.execute(status -> {
            try {
                Long id = jdbc.queryForObject("INSERT INTO dp_data_elem_asset_rel (tenant_id,data_element_id,"
                    + "datasource_id,datasource_name,datasource_type,table_name,column_name,column_type,remark,"
                    + "create_by,creator_id,update_by,updater_id) VALUES (:tenant,:element,:datasource,"
                    + ":datasourceName,:datasourceType,:table,:column,:columnType,:remark,:actor,:user,:actor,:user) "
                    + "RETURNING id", values, Long.class);
                if (id == null) throw new IllegalStateException("Asset relation insert returned no id");
                return id;
            } catch (DataIntegrityViolationException ex) {
                throw ModelingSupport.conflict(ASSET_TAKEN);
            }
        });
    }

    @Transactional
    public void deleteAsset(Principal principal, long elementId, long relId) {
        principal.require("dp:dataElem:edit");
        requireElement(principal, elementId);
        int updated = jdbc.update("UPDATE dp_data_elem_asset_rel SET del_flag='1',update_by=:actor,"
            + "updater_id=:user, update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant "
            + "AND data_element_id=:element AND id=:rel AND del_flag='0'", args(principal, elementId).addValue("rel", relId));
        if (updated != 1) throw ModelingSupport.notFound(ASSET_NOT_FOUND);
    }

    private void requireElement(Principal principal, long elementId) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dp_data_elem WHERE tenant_id=:tenant "
            + "AND id=:element AND del_flag='0'", args(principal, elementId), Integer.class);
        if (count == null || count != 1) throw ModelingSupport.notFound(DataElementService.NOT_FOUND);
    }

    private static MapSqlParameterSource args(Principal principal, long elementId) {
        return ModelingSupport.args(principal).addValue("element", elementId);
    }

    private static MapSqlParameterSource ruleArgs(Principal principal, long elementId, RuleRelInput input) {
        return args(principal, elementId)
            .addValue("type", input.type())
            .addValue("code", input.ruleCode().trim())
            .addValue("name", input.ruleName().trim())
            .addValue("status", input.status())
            .addValue("dimension", ModelingSupport.blankToNull(input.dimensionType()))
            .addValue("description", ModelingSupport.blankToNull(input.ruleDescription()))
            .addValue("err", ModelingSupport.blankToNull(input.errDescription()))
            .addValue("suggestion", ModelingSupport.blankToNull(input.suggestion()))
            .addValue("whereClause", ModelingSupport.blankToNull(input.whereClause()))
            .addValue("ruleType", ModelingSupport.blankToNull(input.ruleType()))
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
    }

    private static RuleRel readRule(ResultSet rs, int rowNum) throws SQLException {
        return new RuleRel(Long.toString(rs.getLong("id")), Long.toString(rs.getLong("data_element_id")),
            rs.getString("type"), rs.getString("rule_code"), rs.getString("rule_name"), rs.getString("status"),
            rs.getString("dimension_type"), rs.getString("rule_description"), rs.getString("err_description"),
            rs.getString("suggestion"), rs.getString("where_clause"), rs.getString("rule_type"),
            rs.getString("remark"), rs.getString("create_by"), ModelingSupport.instant(rs, "create_time"),
            rs.getString("update_by"), ModelingSupport.instant(rs, "update_time"));
    }

    private static AssetRel readAsset(ResultSet rs, int rowNum) throws SQLException {
        return new AssetRel(Long.toString(rs.getLong("id")), Long.toString(rs.getLong("data_element_id")),
            Long.toString(rs.getLong("datasource_id")), rs.getString("datasource_name"),
            rs.getString("datasource_type"), rs.getString("table_name"), rs.getString("column_name"),
            rs.getString("column_type"), rs.getString("remark"), rs.getString("create_by"),
            ModelingSupport.instant(rs, "create_time"));
    }
}
