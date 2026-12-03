package tech.wdata.project;

import java.util.HashSet;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.project.ProjectModels.Project;
import tech.wdata.security.IdentityClient.Principal;

/** Checks project membership and current grants; callers hold the project row lock for mutations. */
@Component
public class ProjectAccess {
    public static final RowMapper<Project> PROJECT = (rs, row) -> new Project(
        rs.getString("id"), rs.getString("name"), rs.getString("manager_id"),
        rs.getString("description"), rs.getString("valid_flag"), rs.getString("remark"),
        rs.getString("code"), rs.getString("create_by"), rs.getTimestamp("create_time").toInstant(),
        rs.getString("update_by"), rs.getTimestamp("update_time").toInstant(), List.of(), null, false);
    private final NamedParameterJdbcTemplate jdbc;

    public ProjectAccess(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Project require(Principal principal, long id, String permission, boolean lock) {
        principal.require(permission);
        MapSqlParameterSource args = args(principal, id);
        Project project;
        try {
            // The lock and permission query must be separate statements. A single SELECT ... FOR
            // UPDATE with an EXISTS subquery can observe a pre-wait READ COMMITTED snapshot.
            project = jdbc.queryForObject("SELECT p.* FROM att_project p WHERE p.tenant_id=:tenant "
                + "AND p.id=:project AND p.del_flag='0'" + (lock ? " FOR UPDATE OF p" : ""),
                args, PROJECT);
        } catch (EmptyResultDataAccessException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "项目不存在或无权访问");
        }
        if (!principal.superAdmin()) {
            Long member = jdbc.queryForObject("SELECT count(*) FROM att_project_user_rel m "
                + "WHERE m.tenant_id=:tenant AND m.project_id=:project AND m.user_id=:user "
                + "AND m.valid_flag='1' AND m.del_flag='0'", args, Long.class);
            if (member == null || member == 0) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "项目不存在或无权访问");
            }
            if (!grants(principal, id).contains(permission)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "没有项目操作权限");
            }
        }
        return project;
    }

    public Set<String> grants(Principal principal, long id) {
        if (principal.superAdmin()) {
            return new HashSet<>(jdbc.queryForList("SELECT code FROM wdata_project_permission",
                new MapSqlParameterSource(), String.class));
        }
        return new HashSet<>(jdbc.queryForList("SELECT DISTINCT rp.permission "
            + "FROM att_project_user_rel m "
            + "JOIN wdata_project_member_role mr ON mr.tenant_id=m.tenant_id "
            + "AND mr.project_id=m.project_id AND mr.member_id=m.id "
            + "JOIN wdata_project_role r ON r.tenant_id=mr.tenant_id AND r.project_id=mr.project_id "
            + "AND r.id=mr.role_id AND r.status='0' "
            + "JOIN wdata_project_role_permission rp ON rp.tenant_id=r.tenant_id "
            + "AND rp.project_id=r.project_id AND rp.role_id=r.id "
            + "WHERE m.tenant_id=:tenant AND m.project_id=:project AND m.user_id=:user "
            + "AND m.valid_flag='1' AND m.del_flag='0'", args(principal, id), String.class));
    }

    public List<Project> withPermissions(Principal principal, List<Project> projects) {
        if (projects.isEmpty()) {
            return List.of();
        }
        List<Long> ids = projects.stream().map(p -> Long.parseLong(p.id())).toList();
        Map<Long, Set<String>> byProject = new HashMap<>();
        Set<Long> administrators = new HashSet<>();
        Map<Long, String> schedulerStatus = new HashMap<>();
        jdbc.query("SELECT project_id,status FROM wdata_scheduler_project "
            + "WHERE tenant_id=:tenant AND project_id IN (:ids)",
            args(principal, ids.get(0)).addValue("ids", ids), rs -> {
                schedulerStatus.put(rs.getLong("project_id"), rs.getString("status"));
            });
        if (principal.superAdmin()) {
            Set<String> all = new HashSet<>(jdbc.queryForList("SELECT code FROM wdata_project_permission",
                new MapSqlParameterSource(), String.class));
            ids.forEach(id -> byProject.put(id, all));
            administrators.addAll(ids);
        } else {
            MapSqlParameterSource args = args(principal, ids.get(0)).addValue("ids", ids);
            administrators.addAll(jdbc.queryForList("SELECT DISTINCT m.project_id FROM att_project_user_rel m "
                + "JOIN wdata_project_member_role mr ON mr.tenant_id=m.tenant_id "
                + "AND mr.project_id=m.project_id AND mr.member_id=m.id "
                + "JOIN wdata_project_role r ON r.tenant_id=mr.tenant_id AND r.project_id=mr.project_id "
                + "AND r.id=mr.role_id WHERE m.tenant_id=:tenant AND m.project_id IN (:ids) "
                + "AND m.user_id=:user AND m.valid_flag='1' AND m.del_flag='0' "
                + "AND r.is_system AND r.code='gly' AND r.status='0'", args, Long.class));
            jdbc.query("SELECT DISTINCT m.project_id,rp.permission FROM att_project_user_rel m "
                + "JOIN wdata_project_member_role mr ON mr.tenant_id=m.tenant_id "
                + "AND mr.project_id=m.project_id AND mr.member_id=m.id "
                + "JOIN wdata_project_role r ON r.tenant_id=mr.tenant_id "
                + "AND r.project_id=mr.project_id AND r.id=mr.role_id AND r.status='0' "
                + "JOIN wdata_project_role_permission rp ON rp.tenant_id=r.tenant_id "
                + "AND rp.project_id=r.project_id AND rp.role_id=r.id "
                + "WHERE m.tenant_id=:tenant AND m.project_id IN (:ids) AND m.user_id=:user "
                + "AND m.valid_flag='1' AND m.del_flag='0'", args, rs -> {
                    String permission = rs.getString("permission");
                    if (principal.permissions().contains("*:*:*") || principal.permissions().contains(permission)) {
                        byProject.computeIfAbsent(rs.getLong("project_id"), unused -> new HashSet<>())
                            .add(permission);
                    }
                });
        }
        List<Project> result = new ArrayList<>(projects.size());
        for (Project p : projects) {
            List<String> permissions = byProject.getOrDefault(Long.parseLong(p.id()), Set.of())
                .stream().sorted().toList();
            result.add(new Project(p.id(), p.name(), p.managerId(), p.description(), p.validFlag(),
                p.remark(), p.code(), p.createBy(), p.createTime(), p.updateBy(), p.updateTime(), permissions,
                schedulerStatus.get(Long.parseLong(p.id())), administrators.contains(Long.parseLong(p.id()))
                    && permissions.contains("att:project:edit")));
        }
        return result;
    }

    public boolean isProjectAdmin(Principal principal, long id) {
        if (principal.superAdmin()) {
            return true;
        }
        Long count = jdbc.queryForObject("SELECT count(*) FROM att_project_user_rel m "
            + "JOIN wdata_project_member_role mr ON mr.tenant_id=m.tenant_id "
            + "AND mr.project_id=m.project_id AND mr.member_id=m.id "
            + "JOIN wdata_project_role r ON r.tenant_id=mr.tenant_id AND r.project_id=mr.project_id "
            + "AND r.id=mr.role_id AND r.code='gly' AND r.status='0' "
            + "WHERE m.tenant_id=:tenant AND m.project_id=:project AND m.user_id=:user "
            + "AND m.valid_flag='1' AND m.del_flag='0'", args(principal, id), Long.class);
        return count != null && count > 0;
    }

    public void requireDelegable(Principal principal, long id, Set<String> permissions) {
        if (principal.superAdmin()) {
            return;
        }
        if (!grants(principal, id).containsAll(permissions)
            || (!principal.permissions().contains("*:*:*")
                && !principal.permissions().containsAll(permissions))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "不能授予本人不具备的权限");
        }
    }

    public static MapSqlParameterSource args(Principal principal, long id) {
        return new MapSqlParameterSource().addValue("tenant", principal.tenantId())
            .addValue("project", id).addValue("user", principal.userId());
    }
}
