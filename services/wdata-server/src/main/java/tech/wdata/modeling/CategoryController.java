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
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.modeling.ModelingModels.Category;
import tech.wdata.modeling.ModelingModels.CategoryInput;
import tech.wdata.modeling.ModelingModels.Id;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

@RestController
@RequestMapping("/wdata/modeling")
public class CategoryController {
    private final CategoryService service;

    public CategoryController(CategoryService service) { this.service = service; }

    @GetMapping("/categories")
    public Result<List<Category>> categories(HttpServletRequest request) {
        return Result.ok(service.tree(principal(request)));
    }

    @PostMapping("/categories")
    public Result<Id> createCategory(HttpServletRequest request, @Valid @RequestBody CategoryInput input) {
        return Result.ok(new Id(Long.toString(service.create(principal(request), input))));
    }

    @PutMapping("/categories/{id}")
    public Result<Void> updateCategory(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody CategoryInput input) {
        service.update(principal(request), id, input);
        return Result.ok(null);
    }

    @PatchMapping("/categories/{id}/status")
    public Result<Void> changeCategoryStatus(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody StatusInput input) {
        service.changeStatus(principal(request), id, input);
        return Result.ok(null);
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/categories/{id}")
    public Result<Void> deleteCategory(HttpServletRequest request, @PathVariable("id") long id) {
        service.delete(principal(request), id);
        return Result.ok(null);
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
