package tech.wdata.metadata;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.metadata.MetadataModels.Id;
import tech.wdata.metadata.MetadataModels.Instance;
import tech.wdata.metadata.MetadataModels.InstanceLog;
import tech.wdata.metadata.MetadataModels.InstanceQuery;
import tech.wdata.metadata.MetadataModels.Page;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.metadata.MetadataModels.Task;
import tech.wdata.metadata.MetadataModels.TaskInput;
import tech.wdata.metadata.MetadataModels.TaskQuery;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** Collection tasks (menu 2725) and their trigger; qData endpoints under `mc/task`. */
@RestController
@RequestMapping("/wdata/metadata")
public class CollectionTaskController {
    private final CollectionTaskService service;

    public CollectionTaskController(CollectionTaskService service) {
        this.service = service;
    }

    @GetMapping("/collection-tasks")
    public Result<Page<Task>> list(HttpServletRequest request,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size,
        @RequestParam(value = "sort", required = false) String sort) {
        return Result.ok(service.list(principal(request), new TaskQuery(name, page, size, sort)));
    }

    @GetMapping("/collection-tasks/{id}")
    public Result<Task> get(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.get(principal(request), id));
    }

    @PostMapping("/collection-tasks")
    public Result<Id> create(HttpServletRequest request, @RequestParam("projectId") long projectId,
        @Valid @RequestBody TaskInput input) {
        return Result.ok(service.create(principal(request), projectId, input));
    }

    @PutMapping("/collection-tasks/{id}")
    public Result<Void> update(HttpServletRequest request, @PathVariable("id") long id,
        @RequestParam("projectId") long projectId, @Valid @RequestBody TaskInput input) {
        service.update(principal(request), projectId, id, input);
        return Result.ok(null);
    }

    @PostMapping("/collection-tasks/{id}/run")
    public Result<Id> run(HttpServletRequest request, @PathVariable("id") long id,
        @RequestParam("projectId") long projectId) {
        return Result.ok(service.run(principal(request), projectId, id));
    }

    /** The datasources the caller may discover in the project; feeds the task form's source picker. */
    @GetMapping("/collection-discoverables")
    public Result<List<DatasourceService.Discoverable>> discoverables(HttpServletRequest request,
        @RequestParam("projectId") long projectId) {
        return Result.ok(service.discoverables(principal(request), projectId));
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
