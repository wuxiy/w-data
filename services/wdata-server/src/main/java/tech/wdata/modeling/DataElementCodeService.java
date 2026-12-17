package tech.wdata.modeling;

import java.util.List;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.wdata.modeling.ModelingModels.CodeInput;
import tech.wdata.modeling.ModelingModels.CodeMap;
import tech.wdata.modeling.ModelingModels.CodeMapInput;
import tech.wdata.modeling.ModelingModels.CodeRow;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The dictionary and the mappings of a code table (qData dp_data_elem_code and dp_code_map). Both belong to
 * data elements of type '2' only. A mapping stores the code value it maps to and reads the code name from
 * the dictionary row, so a code value that a mapping uses can neither change nor be removed.
 */
@Service
public class DataElementCodeService {
    static final String CODE_NOT_FOUND = "代码不存在或无权访问";
    static final String MAP_NOT_FOUND = "代码映射不存在或无权访问";
    private static final String CODE_TAKEN = "代码值已存在";
    private static final String ORIGINAL_TAKEN = "原始值已存在";
    private static final String CODE_MISSING = "代码字典里没有这个代码值";
    private static final String CODE_REFERENCED = "该代码值已被代码映射引用，请先删除对应的映射或只修改代码名称";
    private static final RowMapper<CodeRow> CODE = (rs, rowNum) -> new CodeRow(Long.toString(rs.getLong("id")),
        Long.toString(rs.getLong("data_element_id")), rs.getString("code_value"), rs.getString("code_name"),
        rs.getString("remark"), rs.getString("create_by"), ModelingSupport.instant(rs, "create_time"),
        rs.getString("update_by"), ModelingSupport.instant(rs, "update_time"));
    private static final RowMapper<CodeMap> MAP = (rs, rowNum) -> new CodeMap(Long.toString(rs.getLong("id")),
        Long.toString(rs.getLong("data_element_id")), rs.getString("original_value"), rs.getString("code_value"),
        rs.getString("code_name"), rs.getString("remark"), rs.getString("create_by"),
        ModelingSupport.instant(rs, "create_time"), rs.getString("update_by"),
        ModelingSupport.instant(rs, "update_time"));

    private final NamedParameterJdbcTemplate jdbc;

    public DataElementCodeService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<CodeRow> codes(Principal principal, long elementId) {
        principal.require("dp:dataElem:query");
        requireCodeTable(principal, elementId);
        return jdbc.query("SELECT id, data_element_id, code_value, code_name, remark, create_by, create_time, "
            + "update_by, update_time FROM dp_data_elem_code WHERE tenant_id=:tenant AND data_element_id=:element "
            + "AND del_flag='0' ORDER BY code_value", args(principal, elementId), CODE);
    }

    @Transactional
    public long addCode(Principal principal, long elementId, CodeInput input) {
        principal.require("dp:dataElem:edit");
        requireCodeTable(principal, elementId);
        try {
            Long id = jdbc.queryForObject("INSERT INTO dp_data_elem_code (tenant_id,data_element_id,code_value,"
                + "code_name,remark,create_by,creator_id,update_by,updater_id) VALUES "
                + "(:tenant,:element,:value,:name,:remark,:actor,:user,:actor,:user) RETURNING id",
                codeArgs(principal, elementId, input), Long.class);
            if (id == null) throw new IllegalStateException("Code insert returned no id");
            return id;
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(CODE_TAKEN);
        }
    }

    @Transactional
    public void updateCode(Principal principal, long elementId, long codeId, CodeInput input) {
        principal.require("dp:dataElem:edit");
        requireCodeTable(principal, elementId);
        String previous = codeValueOf(principal, elementId, codeId);
        if (!previous.equals(input.codeValue().trim()) && isReferenced(principal, elementId, previous)) {
            throw ModelingSupport.conflict(CODE_REFERENCED);
        }
        try {
            int updated = jdbc.update("UPDATE dp_data_elem_code SET code_value=:value, code_name=:name, "
                + "remark=:remark, update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND data_element_id=:element AND id=:code AND del_flag='0'",
                codeArgs(principal, elementId, input).addValue("code", codeId));
            if (updated != 1) throw ModelingSupport.notFound(CODE_NOT_FOUND);
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(CODE_TAKEN);
        }
    }

    @Transactional
    public void deleteCode(Principal principal, long elementId, long codeId) {
        principal.require("dp:dataElem:edit");
        requireCodeTable(principal, elementId);
        String codeValue = codeValueOf(principal, elementId, codeId);
        if (isReferenced(principal, elementId, codeValue)) throw ModelingSupport.conflict(CODE_REFERENCED);
        int updated = jdbc.update("UPDATE dp_data_elem_code SET del_flag='1',update_by=:actor,updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND data_element_id=:element AND id=:code "
            + "AND del_flag='0'", args(principal, elementId).addValue("code", codeId));
        if (updated != 1) throw ModelingSupport.notFound(CODE_NOT_FOUND);
    }

    public List<CodeMap> maps(Principal principal, long elementId) {
        principal.require("dp:dataElem:query");
        requireCodeTable(principal, elementId);
        return jdbc.query("SELECT m.id, m.data_element_id, m.original_value, m.code_value, c.code_name, m.remark, "
            + "m.create_by, m.create_time, m.update_by, m.update_time FROM dp_code_map m "
            + "LEFT JOIN dp_data_elem_code c ON c.tenant_id=m.tenant_id "
            + "AND c.data_element_id=m.data_element_id AND c.code_value=m.code_value AND c.del_flag='0' "
            + "WHERE m.tenant_id=:tenant AND m.data_element_id=:element AND m.del_flag='0' "
            + "ORDER BY m.code_value, m.original_value", args(principal, elementId), MAP);
    }

    @Transactional
    public long addMap(Principal principal, long elementId, CodeMapInput input) {
        principal.require("dp:dataElem:edit");
        requireCodeTable(principal, elementId);
        requireCodeValue(principal, elementId, input.codeValue().trim());
        try {
            Long id = jdbc.queryForObject("INSERT INTO dp_code_map (tenant_id,data_element_id,original_value,"
                + "code_value,remark,create_by,creator_id,update_by,updater_id) VALUES "
                + "(:tenant,:element,:original,:value,:remark,:actor,:user,:actor,:user) RETURNING id",
                mapArgs(principal, elementId, input), Long.class);
            if (id == null) throw new IllegalStateException("Code map insert returned no id");
            return id;
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(ORIGINAL_TAKEN);
        }
    }

    @Transactional
    public void updateMap(Principal principal, long elementId, long mapId, CodeMapInput input) {
        principal.require("dp:dataElem:edit");
        requireCodeTable(principal, elementId);
        requireCodeValue(principal, elementId, input.codeValue().trim());
        try {
            int updated = jdbc.update("UPDATE dp_code_map SET original_value=:original, code_value=:value, "
                + "remark=:remark, update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND data_element_id=:element AND id=:map AND del_flag='0'",
                mapArgs(principal, elementId, input).addValue("map", mapId));
            if (updated != 1) throw ModelingSupport.notFound(MAP_NOT_FOUND);
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(ORIGINAL_TAKEN);
        }
    }

    @Transactional
    public void deleteMap(Principal principal, long elementId, long mapId) {
        principal.require("dp:dataElem:edit");
        requireCodeTable(principal, elementId);
        int updated = jdbc.update("UPDATE dp_code_map SET del_flag='1',update_by=:actor,updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND data_element_id=:element AND id=:map "
            + "AND del_flag='0'", args(principal, elementId).addValue("map", mapId));
        if (updated != 1) throw ModelingSupport.notFound(MAP_NOT_FOUND);
    }

    /** The element must exist in the tenant and be a code table. */
    private void requireCodeTable(Principal principal, long elementId) {
        List<String> types = jdbc.queryForList("SELECT type FROM dp_data_elem WHERE tenant_id=:tenant "
            + "AND id=:element AND del_flag='0'", args(principal, elementId), String.class);
        if (types.isEmpty()) throw ModelingSupport.notFound(DataElementService.NOT_FOUND);
        if (!"2".equals(types.get(0))) throw ModelingSupport.bad(DataElementService.CODE_TABLE_ONLY);
    }

    private String codeValueOf(Principal principal, long elementId, long codeId) {
        try {
            return jdbc.queryForObject("SELECT code_value FROM dp_data_elem_code WHERE tenant_id=:tenant "
                + "AND data_element_id=:element AND id=:code AND del_flag='0'",
                args(principal, elementId).addValue("code", codeId), String.class);
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(CODE_NOT_FOUND);
        }
    }

    private boolean isReferenced(Principal principal, long elementId, String codeValue) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dp_code_map WHERE tenant_id=:tenant "
            + "AND data_element_id=:element AND code_value=:value AND del_flag='0'",
            args(principal, elementId).addValue("value", codeValue), Integer.class);
        return count != null && count > 0;
    }

    private void requireCodeValue(Principal principal, long elementId, String codeValue) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dp_data_elem_code WHERE tenant_id=:tenant "
            + "AND data_element_id=:element AND code_value=:value AND del_flag='0'",
            args(principal, elementId).addValue("value", codeValue), Integer.class);
        if (count == null || count != 1) throw ModelingSupport.bad(CODE_MISSING);
    }

    private static MapSqlParameterSource args(Principal principal, long elementId) {
        return ModelingSupport.args(principal).addValue("element", elementId);
    }

    private static MapSqlParameterSource codeArgs(Principal principal, long elementId, CodeInput input) {
        return args(principal, elementId)
            .addValue("value", input.codeValue().trim())
            .addValue("name", input.codeName().trim())
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
    }

    private static MapSqlParameterSource mapArgs(Principal principal, long elementId, CodeMapInput input) {
        return args(principal, elementId)
            .addValue("original", input.originalValue().trim())
            .addValue("value", input.codeValue().trim())
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
    }
}
