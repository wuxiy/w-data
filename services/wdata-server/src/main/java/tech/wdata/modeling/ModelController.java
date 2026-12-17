package tech.wdata.modeling;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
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
import tech.wdata.modeling.ModelingModels.Model;
import tech.wdata.modeling.ModelingModels.ModelColumn;
import tech.wdata.modeling.ModelingModels.ModelColumnInput;
import tech.wdata.modeling.ModelingModels.ModelInput;
import tech.wdata.modeling.ModelingModels.ModelQuery;
import tech.wdata.modeling.ModelingModels.ModelRef;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** Logical models and their columns; qData's menus 2307 (创建模型) and 2354 (逻辑模型属性信息). */
@RestController
@RequestMapping("/wdata/modeling")
public class ModelController {
    private final ModelService models;
    private final ModelColumnService columns;

    public ModelController(ModelService models, ModelColumnService columns) {
        this.models = models;
        this.columns = columns;
    }

    @GetMapping("/models")
    public Result<Page<Model>> models(HttpServletRequest request,
        @RequestParam(value = "keyword", required = false) String keyword,
        @RequestParam(value = "catCode", required = false) String catCode,
        @RequestParam(value = "tableType", required = false) String tableType,
        @RequestParam(value = "createType", required = false) String createType,
        @RequestParam(value = "status", required = false) String status,
        @RequestParam(value = "validFlag", required = false) String validFlag,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size,
        @RequestParam(value = "sort", required = false) String sort) {
        return Result.ok(models.list(principal(request),
            new ModelQuery(keyword, catCode, tableType, createType, status, validFlag, page, size, sort)));
    }

    @GetMapping("/models/{id}")
    public Result<Model> model(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(models.get(principal(request), id));
    }

    @PostMapping("/models")
    public Result<Id> createModel(HttpServletRequest request, @Valid @RequestBody ModelInput input) {
        return Result.ok(new Id(Long.toString(models.create(principal(request), input))));
    }

    @PutMapping("/models/{id}")
    public Result<Void> updateModel(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody ModelInput input) {
        models.update(principal(request), id, input);
        return Result.ok(null);
    }

    @PatchMapping("/models/{id}/status")
    public Result<Void> changeModelStatus(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody StatusInput input) {
        models.changeStatus(principal(request), id, input);
        return Result.ok(null);
    }

    @GetMapping("/models/{id}/columns")
    public Result<List<ModelColumn>> columns(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(columns.columns(principal(request), id));
    }

    @PostMapping("/models/{id}/columns")
    public Result<Id> addColumn(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody ModelColumnInput input) {
        return Result.ok(new Id(Long.toString(columns.add(principal(request), id, input))));
    }

    @PutMapping("/models/{id}/columns/{columnId}")
    public Result<Void> updateColumn(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("columnId") long columnId, @Valid @RequestBody ModelColumnInput input) {
        columns.update(principal(request), id, columnId, input);
        return Result.ok(null);
    }

    @PatchMapping("/models/{id}/columns/{columnId}/status")
    public Result<Void> changeColumnStatus(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("columnId") long columnId, @Valid @RequestBody StatusInput input) {
        columns.changeStatus(principal(request), id, columnId, input);
        return Result.ok(null);
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/models/{id}")
    public Result<Void> deleteModel(HttpServletRequest request, @PathVariable("id") long id) {
        models.delete(principal(request), id);
        return Result.ok(null);
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/models/{id}/columns/{columnId}")
    public Result<Void> deleteColumn(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("columnId") long columnId) {
        columns.delete(principal(request), id, columnId);
        return Result.ok(null);
    }

    /** The models placed in a business category, shown in that category's detail. */
    @GetMapping("/business-categories/{id}/models")
    public Result<List<ModelRef>> modelsOfBusinessCategory(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(models.ofBusinessCategory(principal(request), id));
    }

    /** The models that follow a standard, shown in that standard's detail. */
    @GetMapping("/standards/{id}/models")
    public Result<List<ModelRef>> modelsOfStandard(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(models.ofStandard(principal(request), id));
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
