package tech.wdata.modeling;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.modeling.ModelingModels.Id;
import tech.wdata.modeling.ModelingModels.Layer;
import tech.wdata.modeling.ModelingModels.LayerInput;
import tech.wdata.modeling.ModelingModels.LayerQuery;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.Specification;
import tech.wdata.modeling.ModelingModels.SpecificationInput;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

@RestController
@RequestMapping("/wdata/modeling")
public class ModelingController {
    private final ModelingService service;

    public ModelingController(ModelingService service) { this.service = service; }

    @GetMapping("/data-layers")
    public Result<Page<Layer>> dataLayers(HttpServletRequest request,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "category", required = false) String category,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size,
        @RequestParam(value = "sort", required = false) String sort) {
        return Result.ok(service.list(principal(request), new LayerQuery(name, category, page, size, sort)));
    }

    @PostMapping("/data-layers")
    public Result<Id> createDataLayer(HttpServletRequest request, @Valid @RequestBody LayerInput input) {
        return Result.ok(new Id(Long.toString(service.create(principal(request), input))));
    }

    @PutMapping("/data-layers/{id}")
    public Result<Void> updateDataLayer(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody LayerInput input) {
        service.update(principal(request), id, input);
        return Result.ok(null);
    }

    @PatchMapping("/data-layers/{id}/status")
    public Result<Void> changeDataLayerStatus(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody StatusInput input) {
        service.changeStatus(principal(request), id, input.validFlag());
        return Result.ok(null);
    }

    @GetMapping("/data-layers/{id}/specification")
    public Result<Specification> dataLayerSpecification(HttpServletRequest request,
        @PathVariable("id") long id) {
        return Result.ok(service.specification(principal(request), id));
    }

    @PutMapping("/data-layers/{id}/specification")
    public Result<Void> updateDataLayerSpecification(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody SpecificationInput input) {
        service.updateSpecification(principal(request), id, input);
        return Result.ok(null);
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
