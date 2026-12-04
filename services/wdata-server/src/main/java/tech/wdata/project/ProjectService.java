package tech.wdata.project;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.project.ProjectModels.Member;
import tech.wdata.project.ProjectModels.Page;
import tech.wdata.project.ProjectModels.Project;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectModels.RoleRef;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

@Service
public class ProjectService {
    private final NamedParameterJdbcTemplate jdbc;
    private final IdentityClient identity;
    private final ProjectAccess access;
    private final ProjectRoleService roles;

    public ProjectService(NamedParameterJdbcTemplate jdbc, IdentityClient identity,
        ProjectAccess access, ProjectRoleService roles) {
        this.jdbc = jdbc;
        this.identity = identity;
        this.access = access;
        this.roles = roles;
    }

    public Page<Project> list(Principal principal, String name, Long managerId, int page, int size,
        boolean currentOnly) {
        if (!currentOnly) {
            principal.require("att:project:list");
        }
        if (page < 1 || size < 1 || size > 100 || (long) page * size > 1_000_000
            || (name != null && name.length() > 128)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "分页或筛选条件无效");
        }
        MapSqlParameterSource args = args(principal).addValue("limit", size)
            .addValue("offset", (page - 1) * size);
        StringBuilder where = new StringBuilder(" WHERE p.tenant_id=:tenant AND p.del_flag='0'");
        if (currentOnly) {
            where.append(" AND p.valid_flag='1'");
        }
        if (!principal.superAdmin()) {
            where.append(" AND EXISTS (SELECT 1 FROM att_project_user_rel r WHERE "
                + "r.tenant_id=p.tenant_id AND r.project_id=p.id AND r.user_id=:user "
                + "AND r.valid_flag='1' AND r.del_flag='0' AND EXISTS (SELECT 1 "
                + "FROM wdata_project_member_role mr JOIN wdata_project_role pr "
                + "ON pr.tenant_id=mr.tenant_id AND pr.project_id=mr.project_id AND pr.id=mr.role_id "
                + "JOIN wdata_project_role_permission rp ON rp.tenant_id=pr.tenant_id "
                + "AND rp.project_id=pr.project_id AND rp.role_id=pr.id "
                + "WHERE mr.tenant_id=r.tenant_id AND mr.project_id=r.project_id AND mr.member_id=r.id "
                + "AND pr.status='0' AND rp.permission='att:project:query'))");
            if (!principal.permissions().contains("*:*:*")
                && !principal.permissions().contains("att:project:query")) {
                where.append(" AND FALSE");
            }
        }
        if (name != null && !name.isBlank()) {
            where.append(" AND p.name ILIKE :name ESCAPE '\\'");
            args.addValue("name", "%" + escapeLike(name.trim()) + "%");
        }
        if (managerId != null) {
            where.append(" AND p.manager_id=:manager");
            args.addValue("manager", managerId);
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM att_project p" + where, args, Long.class);
        List<Project> rows = jdbc.query("SELECT p.* FROM att_project p" + where
            + " ORDER BY p.create_time DESC, p.id DESC LIMIT :limit OFFSET :offset", args, ProjectAccess.PROJECT);
        return new Page<>(access.withPermissions(principal, rows), total == null ? 0 : total);
    }

    public Project get(Principal principal, long id) {
        Project project = access.require(principal, id, "att:project:query", false);
        return access.withPermissions(principal, List.of(project)).get(0);
    }

    @Transactional
    public String create(Principal principal, ProjectInput input) {
        principal.require("att:project:add");
        long managerId = positiveId(input.managerId());
        identity.getUser(principal, managerId);
        MapSqlParameterSource values = projectValues(principal, input, managerId);
        Long id = jdbc.queryForObject("INSERT INTO att_project (tenant_id,name,manager_id,description,"
            + "valid_flag,remark,create_by,creator_id,update_by,updater_id) VALUES "
            + "(:tenant,:name,:manager,:description,:valid,:remark,:username,:user,:username,:user) "
            + "RETURNING id", values, Long.class);
        if (id == null) {
            throw new IllegalStateException("Project insert returned no id");
        }
        insertMember(principal, id, managerId);
        roles.initialize(principal, id, managerId);
        jdbc.update("INSERT INTO wdata_scheduler_project (tenant_id,project_id) VALUES (:tenant,:id)",
            args(principal).addValue("id", id));
        return id.toString();
    }

    @Transactional
    public void update(Principal principal, long id, ProjectInput input) {
        principal.require("att:project:edit");
        long managerId = positiveId(input.managerId());
        identity.getUser(principal, managerId);
        Project previous = access.require(principal, id, "att:project:edit", true);
        if (!previous.managerId().equals(input.managerId()) && !access.isProjectAdmin(principal, id)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "只有项目管理员可更换负责人");
        }
        if (!previous.managerId().equals(input.managerId())) {
            roles.checkManagerDelegation(principal, id, managerId);
        }
        MapSqlParameterSource values = projectValues(principal, input, managerId).addValue("id", id);
        jdbc.update("UPDATE att_project SET name=:name, manager_id=:manager, description=:description, "
            + "valid_flag=:valid, remark=:remark, update_by=:username, updater_id=:user, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", values);
        if (!previous.managerId().equals(input.managerId())) {
            insertMember(principal, id, managerId);
            roles.ensureManager(principal, id, managerId);
        }
    }

    @Transactional
    public void delete(Principal principal, long id) {
        principal.require("att:project:remove");
        Project project = access.require(principal, id, "att:project:remove", true);
        List<String> schedulerStates = jdbc.queryForList("SELECT status FROM wdata_scheduler_project "
            + "WHERE tenant_id=:tenant AND project_id=:id", args(principal).addValue("id", id), String.class);
        if (project.code() != null || schedulerStates.size() != 1 || !"PENDING".equals(schedulerStates.get(0))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "调度项目已关联或结果待确认，暂不能删除");
        }
        MapSqlParameterSource values = args(principal).addValue("id", id)
            .addValue("manager", positiveId(project.managerId()));
        Long others = jdbc.queryForObject("SELECT count(*) FROM att_project_user_rel "
            + "WHERE tenant_id=:tenant AND project_id=:id AND user_id<>:manager AND del_flag='0'",
            values, Long.class);
        if (others != null && others > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "请先移除其他项目成员");
        }
        Long dataSources = jdbc.queryForObject("SELECT count(*) FROM da_datasource_project_rel "
            + "WHERE tenant_id=:tenant AND project_id=:id AND valid_flag='1'", values, Long.class);
        if (dataSources != null && dataSources > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "请先取消项目的数据源分配");
        }
        jdbc.update("UPDATE att_project_user_rel SET del_flag='1',update_by=:username,updater_id=:user,"
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND project_id=:id AND del_flag='0'",
            values);
        jdbc.update("UPDATE att_project SET del_flag='1',update_by=:username,updater_id=:user,"
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", values);
    }

    @Transactional
    public void changeStatus(Principal principal, long id, String validFlag) {
        principal.require("att:project:edit");
        access.require(principal, id, "att:project:edit", true);
        jdbc.update("UPDATE att_project SET valid_flag=:valid,update_by=:username,updater_id=:user,"
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
            args(principal).addValue("id", id).addValue("valid", validFlag));
    }

    /** Recheck only; never reissue remote creation after an uncertain outcome. */
    @Transactional
    public void requestSchedulerRecheck(Principal principal, long id) {
        access.require(principal, id, "att:project:edit", true);
        if (!access.isProjectAdmin(principal, id)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "只有项目管理员可重新核验调度项目");
        }
        int changed = jdbc.update("UPDATE wdata_scheduler_project SET status='UNKNOWN',reason=NULL,"
            + "checked_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND project_id=:id "
            + "AND status IN ('UNKNOWN','FAILED')", args(principal).addValue("id", id));
        if (changed == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "当前关联状态无需重新核验");
        }
    }

    public List<Member> members(Principal principal, long id) {
        principal.require("att:projectUserRel:list");
        access.require(principal, id, "att:projectUserRel:list", false);
        Map<String, List<RoleRef>> memberRoles = new HashMap<>();
        MapSqlParameterSource values = args(principal).addValue("id", id);
        jdbc.query("SELECT mr.member_id,r.id,r.name,r.code FROM wdata_project_member_role mr "
            + "JOIN wdata_project_role r ON r.tenant_id=mr.tenant_id AND r.project_id=mr.project_id "
            + "AND r.id=mr.role_id AND r.status='0' WHERE mr.tenant_id=:tenant "
            + "AND mr.project_id=:id ORDER BY r.sort,r.id", values, rs -> {
                memberRoles.computeIfAbsent(rs.getString("member_id"), unused -> new ArrayList<>())
                    .add(new RoleRef(rs.getString("id"), rs.getString("name"), rs.getString("code")));
            });
        return jdbc.query("SELECT * FROM att_project_user_rel WHERE tenant_id=:tenant AND project_id=:id "
            + "AND del_flag='0' ORDER BY id", values, (rs, row) -> new Member(
                rs.getString("id"), rs.getString("project_id"), rs.getString("user_id"),
                rs.getString("valid_flag"), rs.getString("create_by"), rs.getTimestamp("create_time").toInstant(),
                List.copyOf(memberRoles.getOrDefault(rs.getString("id"), List.of()))));
    }

    @Transactional
    public void addMember(Principal principal, long id, long userId) {
        principal.require("att:project:project:add");
        identity.getUser(principal, userId);
        access.require(principal, id, "att:project:project:add", true);
        insertMember(principal, id, userId);
    }

    @Transactional
    public void removeMember(Principal principal, long id, long userId) {
        principal.require("att:projectUserRel:remove");
        Project project = access.require(principal, id, "att:projectUserRel:remove", true);
        if (positiveId(project.managerId()) == userId) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "不能移除项目负责人");
        }
        roles.beforeRemoveMember(principal, id, userId);
        int changed = jdbc.update("UPDATE att_project_user_rel SET del_flag='1',update_by=:username,"
            + "updater_id=:user,update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND project_id=:id "
            + "AND user_id=:member AND del_flag='0'", args(principal).addValue("id", id)
                .addValue("member", userId));
        if (changed == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "成员不存在");
        }
    }

    private void insertMember(Principal principal, long id, long memberId) {
        jdbc.update("INSERT INTO att_project_user_rel (tenant_id,project_id,user_id,create_by,creator_id,"
            + "update_by,updater_id) VALUES (:tenant,:id,:member,:username,:user,:username,:user) "
            + "ON CONFLICT (tenant_id,project_id,user_id) WHERE del_flag='0' "
            + "DO UPDATE SET valid_flag='1',update_by=:username,updater_id=:user,update_time=CURRENT_TIMESTAMP",
            args(principal).addValue("id", id).addValue("member", memberId));
    }

    private MapSqlParameterSource projectValues(Principal principal, ProjectInput input, long managerId) {
        return args(principal).addValue("manager", managerId).addValue("name", input.name().trim())
            .addValue("description", input.description()).addValue("valid", input.validFlag())
            .addValue("remark", input.remark());
    }

    private static MapSqlParameterSource args(Principal principal) {
        String username = principal.username();
        return new MapSqlParameterSource().addValue("tenant", principal.tenantId())
            .addValue("user", principal.userId())
            .addValue("username", username.length() > 32 ? username.substring(0, 32) : username);
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    public static long positiveId(String value) {
        try {
            long id = Long.parseLong(value);
            if (id > 0) {
                return id;
            }
        } catch (NumberFormatException ignored) {
            // Reject invalid and overflowed identifiers uniformly.
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "编号无效");
    }
}
