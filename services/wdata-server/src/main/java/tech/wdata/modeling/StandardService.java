package tech.wdata.modeling;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.wdata.modeling.ModelingModels.ElementRef;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.Standard;
import tech.wdata.modeling.ModelingModels.StandardInput;
import tech.wdata.modeling.ModelingModels.StandardQuery;
import tech.wdata.security.IdentityClient.Principal;

/**
 * Registered standards (qData dp_document). qData spreads the four kinds over four near-clone pages behind
 * four menus; here they are the type of one record and one page. A data element may refer to a standard by
 * its id.
 */
@Service
public class StandardService {
    static final String NOT_FOUND = "标准不存在或无权访问";
    static final String INVALID_REFERENCE = "所选标准不存在";
    private static final String CODE_TAKEN = "已存在相同编码的标准，请修改编码";
    private static final String DATE_INVALID = "日期格式应为 YYYY-MM-DD";
    private static final String CATEGORY_INVALID = "所选类目不存在或已停用";
    private static final Map<String, String> SORTS = Map.of(
        "id,asc", " ORDER BY d.id ASC",
        "id,desc", " ORDER BY d.id DESC",
        "code,asc", " ORDER BY d.code ASC,d.id ASC",
        "code,desc", " ORDER BY d.code DESC,d.id DESC",
        "createTime,asc", " ORDER BY d.create_time ASC,d.id ASC",
        "createTime,desc", " ORDER BY d.create_time DESC,d.id DESC",
        "updateTime,asc", " ORDER BY d.update_time ASC,d.id ASC",
        "updateTime,desc", " ORDER BY d.update_time DESC,d.id DESC");
    private static final String SELECT = "SELECT d.id, d.code, d.name, d.type, d.status, d.cat_code, "
        + "c.name AS category_name, d.issuing_agency, d.version, d.release_date, d.implementation_date, "
        + "d.abolition_date, d.file_url, d.file_name, d.description, d.remark, d.create_by, d.create_time, "
        + "d.update_by, d.update_time FROM dp_document d LEFT JOIN dm_category c "
        + "ON c.tenant_id=d.tenant_id AND c.code=d.cat_code AND c.del_flag='0' "
        + "WHERE d.tenant_id=:tenant AND d.del_flag='0'";
    private static final RowMapper<Standard> MAPPER = StandardService::read;

    private final NamedParameterJdbcTemplate jdbc;

    public StandardService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Page<Standard> list(Principal principal, StandardQuery query) {
        principal.require("dp:document:list");
        String type = blankToNull(query.type());
        String status = blankToNull(query.status());
        if (query.page() < 1 || query.size() < 1 || query.size() > 100
            || (long) query.page() * query.size() > 1_000_000L
            || over(query.code(), 128) || over(query.name(), 128)
            || (type != null && !Set.of("1", "2", "3", "4").contains(type))
            || (status != null && !Set.of("1", "2", "3", "4", "5", "6").contains(status))) {
            throw ModelingSupport.bad("分页或筛选条件无效");
        }
        String sort = SORTS.get(query.sort() == null || query.sort().isBlank() ? "code,asc" : query.sort());
        if (sort == null) throw ModelingSupport.bad("分页或筛选条件无效");
        StringBuilder where = new StringBuilder();
        MapSqlParameterSource values = ModelingSupport.args(principal);
        if (notBlank(query.code())) {
            where.append(" AND d.code LIKE :code");
            values.addValue("code", "%" + ModelingSupport.escapeLike(query.code().trim()) + "%");
        }
        if (notBlank(query.name())) {
            where.append(" AND d.name LIKE :name");
            values.addValue("name", "%" + ModelingSupport.escapeLike(query.name().trim()) + "%");
        }
        if (type != null) {
            where.append(" AND d.type = :type");
            values.addValue("type", type);
        }
        if (status != null) {
            where.append(" AND d.status = :status");
            values.addValue("status", status);
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM dp_document d WHERE d.tenant_id=:tenant "
            + "AND d.del_flag='0'" + where, values, Long.class);
        values.addValue("limit", query.size()).addValue("offset", (long) (query.page() - 1) * query.size());
        List<Standard> rows = jdbc.query(SELECT + where + sort + " LIMIT :limit OFFSET :offset", values, MAPPER);
        return new Page<>(rows, total == null ? 0 : total);
    }

    public Standard get(Principal principal, long id) {
        principal.require("dp:document:query");
        return find(principal, id);
    }

    @Transactional
    public long create(Principal principal, StandardInput input) {
        principal.require("dp:document:add");
        MapSqlParameterSource values = values(principal, input);
        try {
            Long id = jdbc.queryForObject("INSERT INTO dp_document (tenant_id,code,name,type,status,cat_code,"
                + "issuing_agency,version,release_date,implementation_date,abolition_date,file_url,file_name,"
                + "description,remark,create_by,creator_id,update_by,updater_id) VALUES (:tenant,:code,:name,"
                + ":type,:status,:catCode,:agency,:version,:releaseDate,:implementationDate,:abolitionDate,"
                + ":fileUrl,:fileName,:description,:remark,:actor,:user,:actor,:user) RETURNING id",
                values, Long.class);
            if (id == null) throw new IllegalStateException("Standard insert returned no id");
            return id;
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(CODE_TAKEN);
        }
    }

    @Transactional
    public void update(Principal principal, long id, StandardInput input) {
        principal.require("dp:document:edit");
        Standard previous = find(principal, id);
        // A standard may keep a category that was disabled after it was assigned.
        MapSqlParameterSource values = values(principal, input, previous.catCode()).addValue("id", id);
        try {
            int updated = jdbc.update("UPDATE dp_document SET code=:code, name=:name, type=:type, status=:status, "
                + "cat_code=:catCode, issuing_agency=:agency, version=:version, release_date=:releaseDate, "
                + "implementation_date=:implementationDate, abolition_date=:abolitionDate, file_url=:fileUrl, "
                + "file_name=:fileName, description=:description, remark=:remark, "
                + "update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", values);
            if (updated != 1) throw ModelingSupport.notFound(NOT_FOUND);
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(CODE_TAKEN);
        }
    }

    /** The data elements that refer to the standard: a light projection visible with the standard. */
    public List<ElementRef> elements(Principal principal, long id) {
        principal.require("dp:document:query");
        find(principal, id);
        return jdbc.query("SELECT e.id, e.name, e.eng_name, e.type, e.status FROM dp_data_elem e "
            + "WHERE e.tenant_id=:tenant AND e.document_id=:id AND e.del_flag='0' "
            + "ORDER BY e.type, e.name, e.id LIMIT 200",
            ModelingSupport.args(principal).addValue("id", id),
            (rs, row) -> new ElementRef(Long.toString(rs.getLong("id")), rs.getString("name"),
                rs.getString("eng_name"), rs.getString("type"), rs.getString("status")));
    }

    /** Logical delete; refused while data elements or models refer to the standard. */
    @Transactional
    public void delete(Principal principal, long id) {
        principal.require("dp:document:remove");
        find(principal, id);
        long references = ModelingSupport.active(jdbc, principal, "dp_data_elem", "e", "e.document_id=:id", ModelingSupport.of("id", id))
            + ModelingSupport.active(jdbc, principal, "dp_model", "m", "m.document_id=:id", ModelingSupport.of("id", id));
        if (references > 0) throw ModelingSupport.conflict("标准被数据元或模型引用，不能删除");
        ModelingSupport.retire(jdbc, principal, "dp_document", "id=:id", ModelingSupport.of("id", id));
    }

    private Standard find(Principal principal, long id) {
        try {
            return jdbc.queryForObject(SELECT + " AND d.id=:id", ModelingSupport.args(principal).addValue("id", id),
                MAPPER);
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
    }

    private MapSqlParameterSource values(Principal principal, StandardInput input) {
        return values(principal, input, null);
    }

    private MapSqlParameterSource values(Principal principal, StandardInput input, String previousCatCode) {
        String catCode = ModelingSupport.blankToNull(input.catCode());
        if (catCode != null && !catCode.trim().equals(previousCatCode)) requireCategory(principal, catCode);
        return ModelingSupport.args(principal)
            .addValue("code", input.code().trim().toUpperCase(Locale.ROOT))
            .addValue("name", input.name().trim())
            .addValue("type", input.type())
            .addValue("status", input.status())
            .addValue("catCode", catCode == null ? null : catCode.trim())
            .addValue("agency", ModelingSupport.blankToNull(input.issuingAgency()))
            .addValue("version", ModelingSupport.blankToNull(input.version()))
            .addValue("releaseDate", date(input.releaseDate()))
            .addValue("implementationDate", date(input.implementationDate()))
            .addValue("abolitionDate", date(input.abolitionDate()))
            .addValue("fileUrl", ModelingSupport.blankToNull(input.fileUrl()))
            .addValue("fileName", ModelingSupport.blankToNull(input.fileName()))
            .addValue("description", ModelingSupport.blankToNull(input.description()))
            .addValue("remark", ModelingSupport.blankToNull(input.remark()));
    }

    private static LocalDate date(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return LocalDate.parse(value.trim());
        } catch (DateTimeParseException ex) {
            throw ModelingSupport.bad(DATE_INVALID);
        }
    }

    private void requireCategory(Principal principal, String catCode) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM dm_category WHERE tenant_id=:tenant "
            + "AND code=:code AND del_flag='0' AND valid_flag='1'",
            ModelingSupport.args(principal).addValue("code", catCode.trim()), Integer.class);
        if (count == null || count != 1) throw ModelingSupport.bad(CATEGORY_INVALID);
    }

    private static Standard read(ResultSet rs, int rowNum) throws SQLException {
        return new Standard(Long.toString(rs.getLong("id")), rs.getString("code"), rs.getString("name"),
            rs.getString("type"), rs.getString("status"), rs.getString("cat_code"), rs.getString("category_name"),
            rs.getString("issuing_agency"), rs.getString("version"),
            text(rs.getDate("release_date")), text(rs.getDate("implementation_date")),
            text(rs.getDate("abolition_date")), rs.getString("file_url"), rs.getString("file_name"),
            rs.getString("description"), rs.getString("remark"), rs.getString("create_by"),
            ModelingSupport.instant(rs, "create_time"), rs.getString("update_by"),
            ModelingSupport.instant(rs, "update_time"));
    }

    private static String text(java.sql.Date value) {
        return value == null ? null : value.toLocalDate().toString();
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
