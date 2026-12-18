package tech.wdata.metadata;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

/** Tenant arguments, owner verification and error shapes shared by the metadata services. */
final class MetadataSupport {
    private MetadataSupport() {}

    static long ownerOf(IdentityClient identity, Principal principal, String ownerUserId) {
        long owner = MetadataSupport.parseId(ownerUserId);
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

    static Instant of(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }

    static MapSqlParameterSource args(Principal principal) {
        return new MapSqlParameterSource("tenant", principal.tenantId()).addValue("user", principal.userId())
            .addValue("actor", principal.username());
    }

    static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "采集任务不存在或无权访问");
    }
}
