package tech.wdata.modeling;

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
import tech.wdata.modeling.ModelingModels.ElementRef;
import tech.wdata.modeling.ModelingModels.Id;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.Standard;
import tech.wdata.modeling.ModelingModels.StandardInput;
import tech.wdata.modeling.ModelingModels.StandardQuery;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** Registered standards; qData's four kind menus share one endpoint with a type filter. */
@RestController
@RequestMapping("/wdata/modeling")
public class StandardController {
    private final StandardService service;

    public StandardController(StandardService service) { this.service = service; }

    @GetMapping("/standards")
    public Result<Page<Standard>> standards(HttpServletRequest request,
        @RequestParam(value = "code", required = false) String code,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "type", required = false) String type,
        @RequestParam(value = "status", required = false) String status,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size,
        @RequestParam(value = "sort", required = false) String sort) {
        return Result.ok(service.list(principal(request), new StandardQuery(code, name, type, status, page, size, sort)));
    }

    @GetMapping("/standards/{id}")
    public Result<Standard> standard(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.get(principal(request), id));
    }

    @PostMapping("/standards")
    public Result<Id> createStandard(HttpServletRequest request, @Valid @RequestBody StandardInput input) {
        return Result.ok(new Id(Long.toString(service.create(principal(request), input))));
    }

    @PutMapping("/standards/{id}")
    public Result<Void> updateStandard(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody StandardInput input) {
        service.update(principal(request), id, input);
        return Result.ok(null);
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/standards/{id}")
    public Result<Void> deleteStandard(HttpServletRequest request, @PathVariable("id") long id) {
        service.delete(principal(request), id);
        return Result.ok(null);
    }

    @GetMapping("/standards/{id}/elements")
    public Result<List<ElementRef>> elements(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.elements(principal(request), id));
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
