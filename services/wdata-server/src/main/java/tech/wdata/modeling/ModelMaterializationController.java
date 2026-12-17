package tech.wdata.modeling;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.datasource.DatasourceService.Discoverable;
import tech.wdata.modeling.ModelingModels.Id;
import tech.wdata.modeling.ModelingModels.Materialization;
import tech.wdata.modeling.ModelingModels.MaterializationInput;
import tech.wdata.modeling.ModelingModels.MaterializationPreview;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.ProjectInput;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** 发布模型 (qData menu 2731): carry a model into a Doris datasource. Reading needs dp:releaseModel:list;
 * previewing, starting, retrying and rechecking need dp:model:edit. */
@RestController
@RequestMapping("/wdata/modeling")
public class ModelMaterializationController {
    private final ModelMaterializationService service;

    public ModelMaterializationController(ModelMaterializationService service) { this.service = service; }

    @GetMapping("/model-materializations")
    public Result<Page<Materialization>> list(HttpServletRequest request,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size) {
        return Result.ok(service.list(principal(request), page, size));
    }

    @GetMapping("/model-materializations/discoverable")
    public Result<List<Discoverable>> discoverable(HttpServletRequest request,
        @RequestParam("projectId") long projectId) {
        return Result.ok(service.discoverable(principal(request), projectId));
    }

    @PostMapping("/model-materializations/preview")
    public Result<MaterializationPreview> preview(HttpServletRequest request,
        @Valid @RequestBody MaterializationInput input) {
        return Result.ok(service.preview(principal(request), input));
    }

    @GetMapping("/model-materializations/{id}")
    public Result<Materialization> get(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.get(principal(request), id));
    }

    @PostMapping("/model-materializations")
    public Result<Id> create(HttpServletRequest request, @Valid @RequestBody MaterializationInput input) {
        return Result.ok(new Id(Long.toString(service.create(principal(request), input))));
    }

    @PostMapping("/model-materializations/{id}/retry")
    public Result<Materialization> retry(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody ProjectInput input) {
        return Result.ok(service.retry(principal(request), id, input));
    }

    @PostMapping("/model-materializations/{id}/recheck")
    public Result<Materialization> recheck(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody ProjectInput input) {
        return Result.ok(service.recheck(principal(request), id, input));
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
