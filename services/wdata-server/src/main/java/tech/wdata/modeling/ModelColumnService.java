package tech.wdata.modeling;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Locale;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.wdata.modeling.ModelingModels.ModelColumn;
import tech.wdata.modeling.ModelingModels.ModelColumnInput;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient.Principal;

/** The columns of a logical model (qData dp_model_column). An English name appears once per model. */
@Service
public class ModelColumnService {
    static final String NOT_FOUND = "模型字段不存在或无权访问";
    private static final String NAME_TAKEN = "该模型里已存在同名字段";
    private static final String TYPE_INVALID = "字段类型无效";
    private static final String ELEMENT_INVALID = "所选数据元不存在";
    private static final String SELECT = "SELECT c.id, c.model_id, c.eng_name, c.cn_name, c.column_type, "
        + "c.column_length, c.column_scale, c.default_value, c.pk_flag, c.required_flag, c.sort_order, "
        + "c.data_elem_id, e.name AS data_element_name, c.valid_flag, c.remark, c.create_by, c.create_time, "
        + "c.update_by, c.update_time FROM dp_model_column c "
        + "LEFT JOIN dp_data_elem e ON e.tenant_id=c.tenant_id AND e.id=c.data_elem_id AND e.del_flag='0' "
        + "WHERE c.tenant_id=:tenant AND c.model_id=:model AND c.del_flag='0'";
    private static final RowMapper<ModelColumn> MAPPER = ModelColumnService::read;

    private final NamedParameterJdbcTemplate jdbc;

    public ModelColumnService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** The undeleted columns of one model in Doris order, for whoever generates the model's statement. */
    static List<ModelColumn> activeColumns(NamedParameterJdbcTemplate jdbc, Principal principal, long modelId) {
        return jdbc.query(SELECT + " ORDER BY c.sort_order, c.id",
            ModelingSupport.args(principal).addValue("model", modelId), ModelColumnService::read);
    }

    public List<ModelColumn> columns(Principal principal, long modelId) {
        principal.require("dp:model:modelcolumn:list");
        requireModel(principal, modelId);
        return jdbc.query(SELECT + " ORDER BY c.sort_order, c.id", args(principal, modelId), MAPPER);
    }

    @Transactional
    public long add(Principal principal, long modelId, ModelColumnInput input) {
        principal.require("dp:model:modelcolumn:add");
        requireModel(principal, modelId);
        try {
            Long id = jdbc.queryForObject("INSERT INTO dp_model_column (tenant_id,model_id,eng_name,cn_name,"
                + "column_type,column_length,column_scale,default_value,pk_flag,required_flag,sort_order,"
                + "data_elem_id,valid_flag,remark,create_by,creator_id,update_by,updater_id) VALUES "
                + "(:tenant,:model,:engName,:cnName,:columnType,:length,:scale,:defaultValue,:pk,:required,"
                + ":sort,:element,:validFlag,:remark,:actor,:user,:actor,:user) RETURNING id",
                args(principal, modelId, input), Long.class);
            if (id == null) throw new IllegalStateException("Model column insert returned no id");
            return id;
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(NAME_TAKEN);
        }
    }

    @Transactional
    public void update(Principal principal, long modelId, long columnId, ModelColumnInput input) {
        principal.require("dp:model:modelcolumn:edit");
        requireModel(principal, modelId);
        try {
            int updated = jdbc.update("UPDATE dp_model_column SET eng_name=:engName, cn_name=:cnName, "
                + "column_type=:columnType, column_length=:length, column_scale=:scale, "
                + "default_value=:defaultValue, pk_flag=:pk, required_flag=:required, sort_order=:sort, "
                + "data_elem_id=:element, valid_flag=:validFlag, remark=:remark, update_by=:actor, "
                + "updater_id=:user, update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND model_id=:model AND id=:column AND del_flag='0'",
                args(principal, modelId, input).addValue("column", columnId));
            if (updated != 1) throw ModelingSupport.notFound(NOT_FOUND);
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(NAME_TAKEN);
        }
    }

    public void changeStatus(Principal principal, long modelId, long columnId, StatusInput input) {
        principal.require("dp:model:modelcolumn:edit");
        requireModel(principal, modelId);
        int updated = jdbc.update("UPDATE dp_model_column SET valid_flag=:valid,update_by=:actor,"
            + "updater_id=:user, update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND model_id=:model "
            + "AND id=:column AND del_flag='0' AND valid_flag<>:valid",
            ModelingSupport.args(principal).addValue("model", modelId).addValue("column", columnId)
                .addValue("valid", input.validFlag()));
        if (updated == 0) {
            // Either the column is not there, or it already carries the requested status.
            requireColumn(principal, modelId, columnId);
        }
    }

    /**
     * Logical delete of one column; refused once the model is published or has a materialization record,
     * because the table those produced was built from its columns.
     */
    @Transactional
    public void delete(Principal principal, long modelId, long columnId) {
        principal.require("dp:model:modelcolumn:remove");
        requireModel(principal, modelId);
        requireColumn(principal, modelId, columnId);
        long frozen = ModelingSupport.active(jdbc, principal, "dp_model", "m", "m.id=:model AND m.status='1'", ModelingSupport.of("model", modelId))
            + ModelingSupport.active(jdbc, principal, "dp_model_materialized", "r", "r.model_id=:model", ModelingSupport.of("model", modelId));
        if (frozen > 0) throw ModelingSupport.conflict("已发布或已有物化记录的模型不能删除字段");
        ModelingSupport.retire(jdbc, principal, "dp_model_column", "id=:column",
            ModelingSupport.of("column", columnId));
    }

    private void requireModel(Principal principal, long modelId) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dp_model WHERE tenant_id=:tenant AND id=:model "
            + "AND del_flag='0'", ModelingSupport.args(principal).addValue("model", modelId), Integer.class);
        if (count == null || count != 1) throw ModelingSupport.notFound(ModelService.NOT_FOUND);
    }

    private void requireColumn(Principal principal, long modelId, long columnId) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dp_model_column WHERE tenant_id=:tenant "
            + "AND model_id=:model AND id=:column AND del_flag='0'",
            ModelingSupport.args(principal).addValue("model", modelId).addValue("column", columnId), Integer.class);
        if (count == null || count != 1) throw ModelingSupport.notFound(NOT_FOUND);
    }

    private MapSqlParameterSource args(Principal principal, long modelId, ModelColumnInput input) {
        String type = input.columnType().trim().toUpperCase(Locale.ROOT);
        if (!DataElementService.COLUMN_TYPES.contains(type)) throw ModelingSupport.bad(TYPE_INVALID);
        Long element = null;
        if (input.dataElemId() != null && !input.dataElemId().isBlank()) {
            long id = ModelingSupport.parseId(input.dataElemId());
            Integer count = jdbc.queryForObject("SELECT count(*) FROM dp_data_elem WHERE tenant_id=:tenant "
                + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id), Integer.class);
            if (count == null || count != 1) throw ModelingSupport.bad(ELEMENT_INVALID);
            element = id;
        }
        return ModelingSupport.args(principal).addValue("model", modelId)
            .addValue("engName", input.engName().trim())
            .addValue("cnName", ModelingSupport.blankToNull(input.cnName()))
            .addValue("columnType", type)
            .addValue("length", input.columnLength())
            .addValue("scale", input.columnScale())
            .addValue("defaultValue", ModelingSupport.blankToNull(input.defaultValue()))
            .addValue("pk", input.pkFlag())
            .addValue("required", input.requiredFlag())
            .addValue("sort", input.sortOrder() == null ? 0 : input.sortOrder())
            .addValue("element", element)
            .addValue("validFlag", input.validFlag())
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
    }

    private static MapSqlParameterSource args(Principal principal, long modelId) {
        return ModelingSupport.args(principal).addValue("model", modelId);
    }

    private static ModelColumn read(ResultSet rs, int rowNum) throws SQLException {
        return new ModelColumn(Long.toString(rs.getLong("id")), Long.toString(rs.getLong("model_id")),
            rs.getString("eng_name"), rs.getString("cn_name"), rs.getString("column_type"),
            integer(rs, "column_length"), integer(rs, "column_scale"), rs.getString("default_value"),
            rs.getString("pk_flag"), rs.getString("required_flag"), integer(rs, "sort_order"), id(rs, "data_elem_id"),
            rs.getString("data_element_name"), rs.getString("valid_flag"), rs.getString("remark"),
            rs.getString("create_by"), ModelingSupport.instant(rs, "create_time"), rs.getString("update_by"),
            ModelingSupport.instant(rs, "update_time"));
    }

    private static Integer integer(ResultSet rs, String column) throws SQLException {
        int value = rs.getInt(column);
        return rs.wasNull() ? null : value;
    }

    private static String id(ResultSet rs, String column) throws SQLException {
        long value = rs.getLong(column);
        return rs.wasNull() ? null : Long.toString(value);
    }
}
