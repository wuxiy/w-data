package tech.wdata.project;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.project.ProjectModels.Id;
import tech.wdata.project.ProjectModels.Member;
import tech.wdata.project.ProjectModels.MemberInput;
import tech.wdata.project.ProjectModels.Page;
import tech.wdata.project.ProjectModels.Project;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectModels.ProjectPermission;
import tech.wdata.project.ProjectModels.ProjectRole;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.project.ProjectModels.RoleInput;
import tech.wdata.project.ProjectModels.MemberRolesInput;
import tech.wdata.project.ProjectModels.StatusInput;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

@RestController
@RequestMapping("/wdata/projects")
public class ProjectController {
    private final ProjectService projects;
    private final ProjectRoleService roles;

    public ProjectController(ProjectService projects, ProjectRoleService roles) {
        this.projects = projects;
        this.roles = roles;
    }

    @GetMapping
    public Result<Page<Project>> list(HttpServletRequest request,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "managerId", required = false) Long managerId,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size) {
        return Result.ok(projects.list(principal(request), name, managerId, page, size, false));
    }

    @GetMapping("/current")
    public Result<Page<Project>> current(HttpServletRequest request,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "managerId", required = false) Long managerId,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "100") int size) {
        return Result.ok(projects.list(principal(request), name, managerId, page, size, true));
    }

    @GetMapping("/{id}")
    public Result<Project> get(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(projects.get(principal(request), id));
    }

    @PostMapping
    public Result<Id> create(HttpServletRequest request, @Valid @RequestBody ProjectInput input) {
        return Result.ok(new Id(projects.create(principal(request), input)));
    }

    @PutMapping("/{id}")
    public Result<Void> update(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody ProjectInput input) {
        projects.update(principal(request), id, input);
        return Result.ok(null);
    }

    @DeleteMapping("/{id}")
    public Result<Void> delete(HttpServletRequest request, @PathVariable("id") long id) {
        projects.delete(principal(request), id);
        return Result.ok(null);
    }

    @PatchMapping("/{id}/status")
    public Result<Void> changeStatus(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody StatusInput input) {
        projects.changeStatus(principal(request), id, input.validFlag());
        return Result.ok(null);
    }

    @PostMapping("/{id}/scheduler/recheck")
    public Result<Void> recheckScheduler(HttpServletRequest request, @PathVariable("id") long id) {
        projects.requestSchedulerRecheck(principal(request), id);
        return Result.ok(null);
    }

    @GetMapping("/{id}/members")
    public Result<List<Member>> members(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(projects.members(principal(request), id));
    }

    @PostMapping("/{id}/members")
    public Result<Void> addMember(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody MemberInput input) {
        projects.addMember(principal(request), id, ProjectService.positiveId(input.userId()));
        return Result.ok(null);
    }

    @DeleteMapping("/{id}/members/{userId}")
    public Result<Void> removeMember(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("userId") long userId) {
        projects.removeMember(principal(request), id, userId);
        return Result.ok(null);
    }

    @GetMapping("/{id}/roles")
    public Result<List<ProjectRole>> roles(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(roles.list(principal(request), id));
    }

    @GetMapping("/{id}/role-permissions")
    public Result<List<ProjectPermission>> rolePermissions(HttpServletRequest request,
        @PathVariable("id") long id) {
        return Result.ok(roles.permissions(principal(request), id));
    }

    @PostMapping("/{id}/roles")
    public Result<Id> createRole(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody RoleInput input) {
        return Result.ok(new Id(roles.create(principal(request), id, input)));
    }

    @PutMapping("/{id}/roles/{roleId}")
    public Result<Void> updateRole(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("roleId") long roleId, @Valid @RequestBody RoleInput input) {
        roles.update(principal(request), id, roleId, input);
        return Result.ok(null);
    }

    @DeleteMapping("/{id}/roles/{roleId}")
    public Result<Void> deleteRole(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("roleId") long roleId) {
        roles.delete(principal(request), id, roleId);
        return Result.ok(null);
    }

    @PutMapping("/{id}/members/{userId}/roles")
    public Result<Void> assignRoles(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("userId") long userId, @Valid @RequestBody MemberRolesInput input) {
        roles.assign(principal(request), id, userId, input.roleIds());
        return Result.ok(null);
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
