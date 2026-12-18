package tech.wdata.quality;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.security.IdentityClient.Principal;

/** Tenant arguments and error shapes shared by the quality services. */
final class QualitySupport {
    private QualitySupport() {}

    static long parseId(String value) {
        try {
            long id = Long.parseLong(value);
            if (id > 0) return id;
        } catch (NumberFormatException | NullPointerException ignored) {
            // Falls through to the same refusal as a non-positive id.
        }
        throw bad("表单字段无效，请检查后重试");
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

    static MapSqlParameterSource args(long tenantId) {
        return new MapSqlParameterSource("tenant", tenantId);
    }

    static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "质量任务不存在或无权访问");
    }
}
