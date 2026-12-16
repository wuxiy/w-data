package tech.wdata.project;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.project.ProjectModels.Project;
import tech.wdata.project.ProjectModels.ProjectPermission;
import tech.wdata.project.ProjectModels.ProjectRole;
import tech.wdata.project.ProjectModels.RoleInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

@Service
public class ProjectRoleService {
    /**
     * Admin 覆盖层身份查询的目录权限名单（WdataIdentityController.requireDirectoryPermission），
     * 与前端 apps/web/src/lib/api/project.ts 的 DIRECTORY_PERMISSIONS 镜像同一份名单，
     * 由 DirectoryPermissionMirrorTest 守住三处一致。
     */
    static final List<String> DIRECTORY_PERMISSION_CODES = List.of("att:project:list", "att:project:add",
        "att:project:edit", "att:projectUserRel:list", "att:projectUserRel:add", "att:project:project:add");
    private final NamedParameterJdbcTemplate jdbc;
    private final ProjectAccess access;
    private final IdentityClient identity;

    public ProjectRoleService(NamedParameterJdbcTemplate jdbc, ProjectAccess access, IdentityClient identity) {
        this.jdbc = jdbc;
        this.access = access;
        this.identity = identity;
    }

    /** Called within the new project's transaction. */
    void initialize(Principal principal, long projectId, long managerId) {
        MapSqlParameterSource args = args(principal, projectId);
        jdbc.update("INSERT INTO wdata_project_role "
            + "(tenant_id,project_id,name,code,sort,status,is_system,create_by,update_by) "
            + "VALUES (:tenant,:project,'项目管理员','gly',1,'0',TRUE,:username,:username)", args);
        jdbc.update("INSERT INTO wdata_project_role_permission (tenant_id,project_id,role_id,permission) "
            + "SELECT r.tenant_id,r.project_id,r.id,p.code FROM wdata_project_role r "
            + "CROSS JOIN wdata_project_permission p WHERE r.tenant_id=:tenant "
            + "AND r.project_id=:project AND r.code='gly'", args);
        ensureManager(principal, projectId, managerId);
    }

    /** Called while the project row is locked by its caller. */
    void ensureManager(Principal principal, long projectId, long managerId) {
        int inserted = jdbc.update("INSERT INTO wdata_project_member_role "
            + "(tenant_id,project_id,member_id,role_id) SELECT m.tenant_id,m.project_id,m.id,r.id "
            + "FROM att_project_user_rel m JOIN wdata_project_role r "
            + "ON r.tenant_id=m.tenant_id AND r.project_id=m.project_id AND r.code='gly' "
            + "AND r.status='0' WHERE m.tenant_id=:tenant AND m.project_id=:project "
            + "AND m.user_id=:member AND m.valid_flag='1' AND m.del_flag='0' "
            + "ON CONFLICT DO NOTHING", args(principal, projectId).addValue("member", managerId));
        if (inserted == 0 && !memberHasAdmin(principal, projectId, managerId)) {
            throw new IllegalStateException("Project manager role could not be assigned");
        }
    }

    /** A manager change must not bypass the same delegation rules as assigning a role. */
    void checkManagerDelegation(Principal principal, long projectId, long managerId) {
        if (!memberHasAdmin(principal, projectId, managerId)) {
            ProjectRole admin = listUnchecked(principal, projectId).stream()
                .filter(ProjectRole::system).findFirst()
                .orElseThrow(() -> new IllegalStateException("Project administrator role is missing"));
            access.requireDelegable(principal, projectId, new HashSet<>(admin.permissions()));
        }
    }

    public List<ProjectRole> list(Principal principal, long projectId) {
        access.require(principal, projectId, "att:project:role:list", false);
        List<ProjectRole> result = listUnchecked(principal, projectId);
        if (!principal.superAdmin() && (!access.grants(principal, projectId).contains("att:project:role:query")
            || (!principal.permissions().contains("*:*:*")
                && !principal.permissions().contains("att:project:role:query")))) {
            return result.stream().map(r -> new ProjectRole(r.id(), r.name(), r.code(), r.sort(),
                r.status(), r.description(), List.of(), r.system())).toList();
        }
        return result;
    }

    public List<ProjectPermission> permissions(Principal principal, long projectId) {
        access.require(principal, projectId, "att:project:role:list", false);
        return jdbc.query("SELECT code,label,group_name FROM wdata_project_permission ORDER BY sort,code",
            (rs, row) -> new ProjectPermission(rs.getString("code"), rs.getString("label"),
                rs.getString("group_name")));
    }

    private List<ProjectRole> listUnchecked(Principal principal, long projectId) {
        MapSqlParameterSource args = args(principal, projectId);
        List<ProjectRole> roles = jdbc.query("SELECT * FROM wdata_project_role WHERE tenant_id=:tenant "
            + "AND project_id=:project ORDER BY sort,id", args, (rs, row) -> new ProjectRole(
                rs.getString("id"), rs.getString("name"), rs.getString("code"), rs.getInt("sort"),
                rs.getString("status"), rs.getString("description"), List.of(), rs.getBoolean("is_system")));
        Map<String, List<String>> permissions = new LinkedHashMap<>();
        jdbc.query("SELECT role_id,permission FROM wdata_project_role_permission WHERE "
            + "tenant_id=:tenant AND project_id=:project ORDER BY permission", args, rs -> {
                permissions.computeIfAbsent(rs.getString("role_id"), key -> new ArrayList<>())
                    .add(rs.getString("permission"));
            });
        return roles.stream().map(r -> new ProjectRole(r.id(), r.name(), r.code(), r.sort(),
            r.status(), r.description(), List.copyOf(permissions.getOrDefault(r.id(), List.of())),
            r.system())).toList();
    }

    @Transactional
    public String create(Principal principal, long projectId, RoleInput input) {
        access.require(principal, projectId, "att:project:role:add", true);
        Set<String> permissions = checkedPermissions(principal, projectId, input.permissions());
        if ("gly".equalsIgnoreCase(input.code())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "管理员角色标识不可使用");
        }
        MapSqlParameterSource args = roleValues(principal, projectId, input);
        Long roleId;
        try {
            roleId = jdbc.queryForObject("INSERT INTO wdata_project_role "
                + "(tenant_id,project_id,name,code,sort,status,description,create_by,update_by) "
                + "VALUES (:tenant,:project,:name,:code,:sort,:status,:description,:username,:username) "
                + "RETURNING id", args, Long.class);
        } catch (DataIntegrityViolationException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "角色标识已存在");
        }
        if (roleId == null) {
            throw new IllegalStateException("Role insert returned no id");
        }
        replacePermissions(principal, projectId, roleId, permissions);
        return roleId.toString();
    }

    @Transactional
    public void update(Principal principal, long projectId, long roleId, RoleInput input) {
        access.require(principal, projectId, "att:project:role:edit", true);
        access.require(principal, projectId, "att:project:role:query", false);
        ProjectRole old = role(principal, projectId, roleId);
        if (old.system()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "系统管理员角色不可修改");
        }
        if ("gly".equalsIgnoreCase(input.code())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "管理员角色标识不可使用");
        }
        Set<String> permissions = checkedPermissions(principal, projectId, input.permissions());
        access.requireDelegable(principal, projectId, new HashSet<>(old.permissions()));
        if ("1".equals(input.status()) && assignedCount(principal, projectId, roleId) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "角色已分配成员，不能停用");
        }
        try {
            jdbc.update("UPDATE wdata_project_role SET name=:name,code=:code,sort=:sort,status=:status,"
                + "description=:description,update_by=:username,update_time=CURRENT_TIMESTAMP "
                + "WHERE tenant_id=:tenant AND project_id=:project AND id=:role",
                roleValues(principal, projectId, input).addValue("role", roleId));
        } catch (DataIntegrityViolationException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "角色标识已存在");
        }
        replacePermissions(principal, projectId, roleId, permissions);
    }

    @Transactional
    public void delete(Principal principal, long projectId, long roleId) {
        access.require(principal, projectId, "att:project:role:remove", true);
        ProjectRole old = role(principal, projectId, roleId);
        if (old.system()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "系统管理员角色不可删除");
        }
        access.requireDelegable(principal, projectId, new HashSet<>(old.permissions()));
        if (assignedCount(principal, projectId, roleId) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "角色已分配成员，不能删除");
        }
        jdbc.update("DELETE FROM wdata_project_role WHERE tenant_id=:tenant AND project_id=:project AND id=:role",
            args(principal, projectId).addValue("role", roleId));
    }

    @Transactional
    public void assign(Principal principal, long projectId, long userId, List<String> inputRoleIds) {
        Project project = access.require(principal, projectId, "att:projectUserRel:edit", true);
        access.require(principal, projectId, "att:project:role:list", false);
        long memberId = memberId(principal, projectId, userId);
        Set<Long> roleIds = new HashSet<>();
        inputRoleIds.forEach(id -> roleIds.add(ProjectService.positiveId(id)));
        List<ProjectRole> all = listUnchecked(principal, projectId);
        List<ProjectRole> selected = all.stream().filter(r -> roleIds.contains(Long.parseLong(r.id()))).toList();
        if (selected.size() != roleIds.size() || selected.stream().anyMatch(r -> !"0".equals(r.status()))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "角色不存在、已停用或不属于当前项目");
        }
        Set<Long> oldIds = memberRoleIds(principal, projectId, memberId);
        boolean hadAdmin = all.stream().anyMatch(r -> r.system() && oldIds.contains(Long.parseLong(r.id())));
        boolean willAdmin = selected.stream().anyMatch(ProjectRole::system);
        if (hadAdmin != willAdmin && !access.isProjectAdmin(principal, projectId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "只有项目管理员可调整管理员角色");
        }
        if (hadAdmin && !willAdmin) {
            if (project.managerId().equals(Long.toString(userId))) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "项目负责人必须保留管理员角色");
            }
            requireOtherActiveAdmin(principal, projectId, userId);
        }
        Set<String> changedPermissions = new HashSet<>();
        all.stream().filter(r -> oldIds.contains(Long.parseLong(r.id())) || roleIds.contains(Long.parseLong(r.id())))
            .forEach(r -> changedPermissions.addAll(r.permissions()));
        access.requireDelegable(principal, projectId, changedPermissions);
        MapSqlParameterSource args = args(principal, projectId).addValue("memberId", memberId);
        jdbc.update("DELETE FROM wdata_project_member_role WHERE tenant_id=:tenant "
            + "AND project_id=:project AND member_id=:memberId", args);
        for (Long roleId : roleIds) {
            jdbc.update("INSERT INTO wdata_project_member_role (tenant_id,project_id,member_id,role_id) "
                + "VALUES (:tenant,:project,:memberId,:role)", args.addValue("role", roleId));
        }
    }

    /** Called after the project row and actor's member-removal permission are locked and checked. */
    void beforeRemoveMember(Principal principal, long projectId, long userId) {
        long memberId = memberId(principal, projectId, userId);
        Set<Long> oldIds = memberRoleIds(principal, projectId, memberId);
        List<ProjectRole> old = listUnchecked(principal, projectId).stream()
            .filter(r -> oldIds.contains(Long.parseLong(r.id()))).toList();
        if (old.stream().anyMatch(ProjectRole::system)) {
            if (!access.isProjectAdmin(principal, projectId)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "只有项目管理员可移除管理员");
            }
            requireOtherActiveAdmin(principal, projectId, userId);
        }
        Set<String> permissions = new HashSet<>();
        old.forEach(r -> permissions.addAll(r.permissions()));
        access.requireDelegable(principal, projectId, permissions);
        jdbc.update("DELETE FROM wdata_project_member_role WHERE tenant_id=:tenant "
            + "AND project_id=:project AND member_id=:memberId",
            args(principal, projectId).addValue("memberId", memberId));
    }

    private ProjectRole role(Principal principal, long projectId, long roleId) {
        return listUnchecked(principal, projectId).stream().filter(r -> r.id().equals(Long.toString(roleId)))
            .findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "角色不存在"));
    }

    private Set<String> checkedPermissions(Principal principal, long projectId, List<String> requested) {
        Set<String> permissions = new HashSet<>(requested);
        Set<String> available = new HashSet<>(jdbc.queryForList("SELECT code FROM wdata_project_permission",
            new MapSqlParameterSource(), String.class));
        if (!available.containsAll(permissions)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "包含未知的项目权限");
        }
        access.requireDelegable(principal, projectId, permissions);
        return permissions;
    }

    private void replacePermissions(Principal principal, long projectId, long roleId, Set<String> permissions) {
        MapSqlParameterSource args = args(principal, projectId).addValue("role", roleId);
        jdbc.update("DELETE FROM wdata_project_role_permission WHERE tenant_id=:tenant "
            + "AND project_id=:project AND role_id=:role", args);
        for (String permission : permissions) {
            jdbc.update("INSERT INTO wdata_project_role_permission (tenant_id,project_id,role_id,permission) "
                + "VALUES (:tenant,:project,:role,:permission)", args.addValue("permission", permission));
        }
    }

    private long memberId(Principal principal, long projectId, long userId) {
        try {
            Long value = jdbc.queryForObject("SELECT id FROM att_project_user_rel WHERE tenant_id=:tenant "
                + "AND project_id=:project AND user_id=:member AND valid_flag='1' AND del_flag='0'",
                args(principal, projectId).addValue("member", userId), Long.class);
            if (value != null) {
                return value;
            }
        } catch (EmptyResultDataAccessException ignored) {
            // Use the same response for absent and inactive members.
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "项目成员不存在");
    }

    private Set<Long> memberRoleIds(Principal principal, long projectId, long memberId) {
        return new HashSet<>(jdbc.queryForList("SELECT role_id FROM wdata_project_member_role "
            + "WHERE tenant_id=:tenant AND project_id=:project AND member_id=:memberId",
            args(principal, projectId).addValue("memberId", memberId), Long.class));
    }

    private long assignedCount(Principal principal, long projectId, long roleId) {
        Long count = jdbc.queryForObject("SELECT count(*) FROM wdata_project_member_role mr "
            + "JOIN att_project_user_rel m ON m.tenant_id=mr.tenant_id AND m.project_id=mr.project_id "
            + "AND m.id=mr.member_id WHERE mr.tenant_id=:tenant AND mr.project_id=:project "
            + "AND mr.role_id=:role AND m.valid_flag='1' AND m.del_flag='0'",
            args(principal, projectId).addValue("role", roleId), Long.class);
        return count == null ? 0 : count;
    }

    /**
     * 「至少保留一名项目管理员」按 ContiNew 中仍启用的管理员判定。其他管理员（去掉被操作者）列表为空时
     * 直接 409，不查询身份服务；列表不为空时先校验操作者的本地目录权限，再逐个向身份服务核对——
     * 得到 400（用户不存在或已停用）的管理员不计入，其余异常原样抛出，请求失败且不写入任何数据
     * （失败闭合），至少计入一名才放行。判定发生在持有项目行锁之后，并发卸任的后到者看到的是
     * 先到者提交后的状态。
     */
    private void requireOtherActiveAdmin(Principal principal, long projectId, long operatedUserId) {
        List<Long> others = jdbc.queryForList("SELECT DISTINCT m.user_id FROM wdata_project_member_role mr "
            + "JOIN wdata_project_role r ON r.tenant_id=mr.tenant_id AND r.project_id=mr.project_id "
            + "AND r.id=mr.role_id AND r.code='gly' AND r.status='0' "
            + "JOIN att_project_user_rel m ON m.tenant_id=mr.tenant_id AND m.project_id=mr.project_id "
            + "AND m.id=mr.member_id AND m.valid_flag='1' AND m.del_flag='0' AND m.user_id<>:operated "
            + "WHERE mr.tenant_id=:tenant AND mr.project_id=:project",
            args(principal, projectId).addValue("operated", operatedUserId), Long.class);
        if (others.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "至少保留一名项目管理员");
        }
        if (!hasDirectoryPermission(principal)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                "当前账号没有人员目录权限，不能撤销或移除项目管理员");
        }
        long active = 0;
        for (Long userId : others) {
            try {
                identity.getUser(principal, userId);
                active++;
            } catch (ResponseStatusException ex) {
                if (ex.getStatusCode().value() != HttpStatus.BAD_REQUEST.value()) {
                    throw ex;
                }
            }
        }
        if (active == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "至少保留一名项目管理员");
        }
    }

    /** 与覆盖层 requireDirectoryPermission 相同的判定；操作者权限集是请求进入时取得的快照。 */
    static boolean hasDirectoryPermission(Principal principal) {
        return principal.superAdmin() || principal.permissions().contains("*:*:*")
            || principal.permissions().stream().anyMatch(DIRECTORY_PERMISSION_CODES::contains);
    }

    private boolean memberHasAdmin(Principal principal, long projectId, long userId) {
        Long count = jdbc.queryForObject("SELECT count(*) FROM wdata_project_member_role mr "
            + "JOIN wdata_project_role r ON r.tenant_id=mr.tenant_id AND r.project_id=mr.project_id "
            + "AND r.id=mr.role_id AND r.code='gly' AND r.status='0' "
            + "JOIN att_project_user_rel m ON m.tenant_id=mr.tenant_id AND m.project_id=mr.project_id "
            + "AND m.id=mr.member_id AND m.user_id=:member AND m.valid_flag='1' AND m.del_flag='0' "
            + "WHERE mr.tenant_id=:tenant AND mr.project_id=:project",
            args(principal, projectId).addValue("member", userId), Long.class);
        return count != null && count > 0;
    }

    private static MapSqlParameterSource roleValues(Principal principal, long projectId, RoleInput input) {
        return args(principal, projectId).addValue("name", input.name().trim())
            .addValue("code", input.code()).addValue("sort", input.sort())
            .addValue("status", input.status()).addValue("description", input.description());
    }

    private static MapSqlParameterSource args(Principal principal, long projectId) {
        String username = principal.username();
        return ProjectAccess.args(principal, projectId)
            .addValue("username", username.length() > 32 ? username.substring(0, 32) : username);
    }
}
