package tech.wdata.metadata;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import java.util.List;
import tech.wdata.metadata.MetadataModels.Instance;
import tech.wdata.metadata.MetadataModels.InstanceLog;
import tech.wdata.metadata.MetadataModels.InstanceQuery;
import tech.wdata.metadata.MetadataModels.Page;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** Collection instances (menu 2726) and their logs; qData endpoints under `mc/instance`. */
@RestController
@RequestMapping("/wdata/metadata")
public class CollectionInstanceController {
    private final CollectionTaskService service;

    public CollectionInstanceController(CollectionTaskService service) {
        this.service = service;
    }

    @GetMapping("/collection-instances")
    public Result<Page<Instance>> list(HttpServletRequest request,
        @RequestParam(value = "taskId", required = false) String taskId,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size) {
        return Result.ok(service.instances(principal(request), new InstanceQuery(taskId, page, size)));
    }

    @GetMapping("/collection-instances/{id}/logs")
    public Result<List<InstanceLog>> logs(HttpServletRequest request, @PathVariable("id") long instanceId) {
        return Result.ok(service.logs(principal(request), instanceId));
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
