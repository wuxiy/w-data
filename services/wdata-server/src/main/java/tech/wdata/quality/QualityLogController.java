package tech.wdata.quality;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.quality.QualityModels.LogQuery;
import tech.wdata.quality.QualityModels.Page;
import tech.wdata.quality.QualityModels.QualityLog;
import tech.wdata.quality.QualityModels.QualityLogDetail;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** Executions of quality tasks (qData menu 2563 and its detail button 2564). */
@RestController
@RequestMapping("/wdata/quality")
public class QualityLogController {
    private final QualityLogService service;

    public QualityLogController(QualityLogService service) {
        this.service = service;
    }

    @GetMapping("/logs")
    public Result<Page<QualityLog>> list(HttpServletRequest request,
        @RequestParam(value = "taskId", required = false) String taskId,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size) {
        return Result.ok(service.list(principal(request), new LogQuery(taskId, page, size)));
    }

    @GetMapping("/logs/{id}")
    public Result<QualityLogDetail> detail(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.detail(principal(request), id));
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
