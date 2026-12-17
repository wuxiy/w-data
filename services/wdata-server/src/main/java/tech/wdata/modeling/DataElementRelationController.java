package tech.wdata.modeling;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.datasource.DatasourceService.Discoverable;
import tech.wdata.modeling.ModelingModels.AssetRel;
import tech.wdata.modeling.ModelingModels.AssetRelInput;
import tech.wdata.modeling.ModelingModels.Id;
import tech.wdata.modeling.ModelingModels.RuleRel;
import tech.wdata.modeling.ModelingModels.RuleRelInput;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** Rule and asset relations of a data element. No permission strings of their own (qData hides those
 * menus): reading needs dp:dataElem:query, writing dp:dataElem:edit. */
@RestController
@RequestMapping("/wdata/modeling")
public class DataElementRelationController {
    private final DataElementRelationService service;

    public DataElementRelationController(DataElementRelationService service) { this.service = service; }

    @GetMapping("/data-elements/{id}/rules")
    public Result<List<RuleRel>> rules(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.rules(principal(request), id));
    }

    @PostMapping("/data-elements/{id}/rules")
    public Result<Id> addRule(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody RuleRelInput input) {
        return Result.ok(new Id(Long.toString(service.addRule(principal(request), id, input))));
    }

    @PutMapping("/data-elements/{id}/rules/{relId}")
    public Result<Void> updateRule(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("relId") long relId, @Valid @RequestBody RuleRelInput input) {
        service.updateRule(principal(request), id, relId, input);
        return Result.ok(null);
    }

    @DeleteMapping("/data-elements/{id}/rules/{relId}")
    public Result<Void> deleteRule(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("relId") long relId) {
        service.deleteRule(principal(request), id, relId);
        return Result.ok(null);
    }

    /** The datasources the caller may discover in the project, for the asset picker. */
    @GetMapping("/data-elements/{id}/assets/discoverable")
    public Result<List<Discoverable>> discoverable(HttpServletRequest request, @PathVariable("id") long id,
        @RequestParam("projectId") long projectId) {
        return Result.ok(service.discoverable(principal(request), id, projectId));
    }

    @GetMapping("/data-elements/{id}/assets")
    public Result<List<AssetRel>> assets(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.assets(principal(request), id));
    }

    @PostMapping("/data-elements/{id}/assets")
    public Result<Id> addAsset(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody AssetRelInput input) {
        return Result.ok(new Id(Long.toString(service.addAsset(principal(request), id, input))));
    }

    @DeleteMapping("/data-elements/{id}/assets/{relId}")
    public Result<Void> deleteAsset(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("relId") long relId) {
        service.deleteAsset(principal(request), id, relId);
        return Result.ok(null);
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
