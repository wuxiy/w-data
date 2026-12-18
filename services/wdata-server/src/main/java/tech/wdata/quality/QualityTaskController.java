package tech.wdata.quality;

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
import tech.wdata.datasource.DatasourceService;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.quality.QualityModels.Id;
import tech.wdata.quality.QualityModels.Page;
import tech.wdata.quality.QualityModels.Task;
import tech.wdata.quality.QualityModels.TaskDetail;
import tech.wdata.quality.QualityModels.TaskInput;
import tech.wdata.quality.QualityModels.TaskQuery;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** Quality tasks (qData menu 2565 and its buttons); the wizard's discovery feeds the object and rule steps. */
@RestController
@RequestMapping("/wdata/quality")
public class QualityTaskController {
    private final QualityTaskService service;
    private final QualityLogService logs;

    public QualityTaskController(QualityTaskService service, QualityLogService logs) {
        this.service = service;
        this.logs = logs;
    }

    /** Executes the task once in the background (qData button 2566 `da:qualityTask:once`). */
    @PostMapping("/tasks/{id}/run")
    public Result<Id> run(HttpServletRequest request, @PathVariable("id") long id,
        @RequestParam("projectId") long projectId) {
        return Result.ok(logs.trigger(principal(request), id, projectId));
    }

    @GetMapping("/tasks")
    public Result<Page<Task>> list(HttpServletRequest request,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size) {
        return Result.ok(service.list(principal(request), new TaskQuery(name, page, size)));
    }

    @GetMapping("/tasks/discoverable")
    public Result<List<DatasourceService.Discoverable>> discoverables(HttpServletRequest request,
        @RequestParam("projectId") long projectId) {
        return Result.ok(service.discoverables(principal(request), projectId));
    }

    @GetMapping("/tasks/columns")
    public Result<List<String>> columns(HttpServletRequest request, @RequestParam("projectId") long projectId,
        @RequestParam("datasourceId") long datasourceId, @RequestParam("table") String table) {
        return Result.ok(service.columns(principal(request), projectId, datasourceId, table));
    }

    @GetMapping("/tasks/{id}")
    public Result<TaskDetail> detail(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.detail(principal(request), id));
    }

    @PostMapping("/tasks")
    public Result<Id> create(HttpServletRequest request, @Valid @RequestBody TaskInput input) {
        return Result.ok(service.create(principal(request), input));
    }

    @PutMapping("/tasks/{id}")
    public Result<Void> update(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody TaskInput input) {
        service.update(principal(request), id, input);
        return Result.ok(null);
    }

    static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
