package tech.wdata.project;

import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import tech.wdata.linkage.ProjectLinkTargets;

/** The scheduler's only reach into project rows; every statement here touches `att_project` alone. */
@Component
public class JdbcProjectLinkTargets implements ProjectLinkTargets {
    private final NamedParameterJdbcTemplate jdbc;

    public JdbcProjectLinkTargets(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<Held> tryLockActiveCode(long tenantId, long projectId) {
        return hold(tenantId, projectId, " FOR UPDATE SKIP LOCKED");
    }

    @Override
    public boolean isActive(long tenantId, long projectId) {
        Long active = jdbc.queryForObject("SELECT count(*) FROM att_project WHERE tenant_id=:tenant "
            + "AND id=:project AND del_flag='0'", args(tenantId, projectId), Long.class);
        return active != null && active > 0;
    }

    @Override
    public Optional<Held> lockActiveCode(long tenantId, long projectId) {
        return hold(tenantId, projectId, " FOR UPDATE");
    }

    @Override
    public void assignCode(long tenantId, long projectId, String remoteCode) {
        jdbc.update("UPDATE att_project SET code=:code WHERE tenant_id=:tenant AND id=:project "
            + "AND del_flag='0'", args(tenantId, projectId).addValue("code", remoteCode));
    }

    private Optional<Held> hold(long tenantId, long projectId, String lock) {
        List<String> codes = jdbc.query("SELECT code FROM att_project WHERE tenant_id=:tenant "
            + "AND id=:project AND del_flag='0'" + lock, args(tenantId, projectId),
            (rs, n) -> rs.getString("code"));
        return codes.isEmpty() ? Optional.empty() : Optional.of(new Held(codes.get(0)));
    }

    private static MapSqlParameterSource args(long tenantId, long projectId) {
        return new MapSqlParameterSource("tenant", tenantId).addValue("project", projectId);
    }
}
