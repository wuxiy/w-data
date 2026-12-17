package tech.wdata.modeling;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

/** Tenant arguments, owner verification and error shapes shared by the modeling services. */
final class ModelingSupport {
    private ModelingSupport() {}

    static long ownerOf(IdentityClient identity, Principal principal, String ownerUserId) {
        long owner = parseId(ownerUserId);
        identity.getUser(principal, owner);
        return owner;
    }

    static long parseId(String value) {
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException ex) {
            throw bad("表单字段无效，请检查后重试");
        }
    }

    static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }

    static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }

    /**
     * Undeleted rows of the caller's tenant that match {@code where}; a delete must not orphan them.
     * {@code table} and {@code alias} are compile-time constants of this package.
     */
    static long active(NamedParameterJdbcTemplate jdbc, Principal principal, String table, String alias,
        String where, Map<String, Object> values) {
        MapSqlParameterSource args = args(principal);
        values.forEach(args::addValue);
        Long count = jdbc.queryForObject("SELECT count(*) FROM " + table + " " + alias + " WHERE "
            + alias + ".tenant_id=:tenant AND " + alias + ".del_flag='0' AND " + where, args, Long.class);
        return count == null ? 0 : count;
    }

    /** Logical delete of the rows a delete takes with it; returns the affected row count. */
    static int retire(NamedParameterJdbcTemplate jdbc, Principal principal, String table, String where,
        Map<String, Object> values) {
        MapSqlParameterSource args = args(principal);
        values.forEach(args::addValue);
        return jdbc.update("UPDATE " + table + " SET del_flag='1', update_by=:actor, updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND del_flag='0' AND " + where, args);
    }

    static Map<String, Object> of(String key, Object value) {
        return java.util.Map.of(key, value);
    }

    static MapSqlParameterSource args(Principal principal) {
        return new MapSqlParameterSource("tenant", principal.tenantId()).addValue("user", principal.userId())
            .addValue("actor", principal.username());
    }

    static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    static ResponseStatusException notFound(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }

    static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
