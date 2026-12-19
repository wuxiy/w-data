package tech.wdata.quality;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.quality.QualityModels.LogQuery;
import tech.wdata.quality.QualityModels.Page;
import tech.wdata.quality.QualityModels.QualityLog;
import tech.wdata.quality.QualityModels.AssetResult;
import tech.wdata.quality.QualityModels.ProblemPage;
import tech.wdata.quality.QualityModels.QualityLogDetail;
import tech.wdata.quality.QualityModels.RemarkInput;
import tech.wdata.quality.QualityModels.SpotCheck;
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

    /** A page of one rule's problem rows. */
    @GetMapping("/logs/{id}/evaluates/{evaluateLogId}/problems")
    public Result<ProblemPage> problems(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("evaluateLogId") long evaluateLogId,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size) {
        return Result.ok(service.problems(principal(request), id, evaluateLogId, page, size));
    }

    /** A reader's note on one problem row (`da:qualityLog:edit`). */
    @PatchMapping("/problems/{problemId}")
    public Result<Void> updateProblem(HttpServletRequest request, @PathVariable("problemId") long problemId,
        @Valid @RequestBody RemarkInput input) {
        service.updateProblem(principal(request), problemId, input);
        return Result.ok(null);
    }

    /** The spot check: the failing rows (`kind=error`) or the passing rows (`kind=pass`) of one checked rule. */
    @GetMapping("/logs/{id}/evaluates/{evaluateLogId}/spot-check")
    public Result<SpotCheck> spotCheck(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("evaluateLogId") long evaluateLogId, @RequestParam("projectId") long projectId,
        @RequestParam(value = "kind", defaultValue = "error") String kind) {
        if (!"error".equals(kind) && !"pass".equals(kind)) {
            throw tech.wdata.quality.QualitySupport.bad("抽查类型无效");
        }
        return Result.ok(service.spotCheck(principal(request), id, evaluateLogId, projectId, "pass".equals(kind)));
    }

    /** The quality tasks created for an asset with their latest execution, for the asset's quality tab. */
    @GetMapping("/asset-results")
    public Result<List<AssetResult>> assetResults(HttpServletRequest request, @RequestParam("assetId") long assetId) {
        return Result.ok(service.assetResults(principal(request), assetId));
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
