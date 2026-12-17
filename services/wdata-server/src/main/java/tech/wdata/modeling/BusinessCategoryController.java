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
import tech.wdata.modeling.ModelingModels.BusinessCategory;
import tech.wdata.modeling.ModelingModels.BusinessCategoryInput;
import tech.wdata.modeling.ModelingModels.Id;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

@RestController
@RequestMapping("/wdata/modeling")
public class BusinessCategoryController {
    private final BusinessCategoryService service;

    public BusinessCategoryController(BusinessCategoryService service) { this.service = service; }

    @GetMapping("/business-categories")
    public Result<List<BusinessCategory>> businessCategories(HttpServletRequest request) {
        return Result.ok(service.tree(principal(request)));
    }

    @GetMapping("/business-categories/{id}")
    public Result<BusinessCategory> businessCategory(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.get(principal(request), id));
    }

    @PostMapping("/business-categories")
    public Result<Id> createBusinessCategory(HttpServletRequest request,
        @Valid @RequestBody BusinessCategoryInput input) {
        return Result.ok(new Id(Long.toString(service.create(principal(request), input))));
    }

    @PutMapping("/business-categories/{id}")
    public Result<Void> updateBusinessCategory(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody BusinessCategoryInput input) {
        service.update(principal(request), id, input);
        return Result.ok(null);
    }

    @PatchMapping("/business-categories/{id}/status")
    public Result<Void> changeBusinessCategoryStatus(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody StatusInput input) {
        service.changeStatus(principal(request), id, input);
        return Result.ok(null);
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/business-categories/{id}")
    public Result<Void> deleteBusinessCategory(HttpServletRequest request, @PathVariable("id") long id) {
        service.delete(principal(request), id);
        return Result.ok(null);
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
