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
import tech.wdata.modeling.ModelingModels.DataDomain;
import tech.wdata.modeling.ModelingModels.DataDomainQuery;
import tech.wdata.modeling.ModelingModels.Id;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.modeling.ModelingModels.DataDomainInput;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

@RestController
@RequestMapping("/wdata/modeling")
public class DataDomainController {
    private final DataDomainService service;

    public DataDomainController(DataDomainService service) { this.service = service; }

    @GetMapping("/data-domains")
    public Result<Page<DataDomain>> dataDomains(HttpServletRequest request,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "engName", required = false) String engName,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size,
        @RequestParam(value = "sort", required = false) String sort) {
        return Result.ok(service.list(principal(request), new DataDomainQuery(name, engName, page, size, sort)));
    }

    @PostMapping("/data-domains")
    public Result<Id> createDataDomain(HttpServletRequest request, @Valid @RequestBody DataDomainInput input) {
        return Result.ok(new Id(Long.toString(service.create(principal(request), input))));
    }

    @PutMapping("/data-domains/{id}")
    public Result<Void> updateDataDomain(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody DataDomainInput input) {
        service.update(principal(request), id, input);
        return Result.ok(null);
    }

    @PatchMapping("/data-domains/{id}/status")
    public Result<Void> changeDataDomainStatus(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody StatusInput input) {
        service.changeStatus(principal(request), id, input);
        return Result.ok(null);
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/data-domains/{id}")
    public Result<Void> deleteDataDomain(HttpServletRequest request, @PathVariable("id") long id) {
        service.delete(principal(request), id);
        return Result.ok(null);
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
