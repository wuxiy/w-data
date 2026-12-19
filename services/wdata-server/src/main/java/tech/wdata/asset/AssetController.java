package tech.wdata.asset;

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
import tech.wdata.asset.AssetModels.Asset;
import tech.wdata.asset.AssetModels.AssetColumn;
import tech.wdata.asset.AssetModels.AssetInput;
import tech.wdata.asset.AssetModels.AssetQuery;
import tech.wdata.asset.AssetModels.ColumnInput;
import tech.wdata.asset.AssetModels.Id;
import tech.wdata.asset.AssetModels.Lineage;
import tech.wdata.asset.AssetModels.Page;
import tech.wdata.asset.AssetModels.QueryResult;
import tech.wdata.asset.AssetModels.RegisterInput;
import org.springframework.web.bind.annotation.PostMapping;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** The asset catalog (menu 2329) and its column snapshots (menu 2322); qData endpoints under da/asset. */
@RestController
@RequestMapping("/wdata/assets")
public class AssetController {
    private final AssetService service;
    private final LineageService lineage;

    public AssetController(AssetService service, LineageService lineage) {
        this.service = service;
        this.lineage = lineage;
    }

    @GetMapping
    public Result<Page<Asset>> list(HttpServletRequest request,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "status", required = false) String status,
        @RequestParam(value = "tableType", required = false) String tableType,
        @RequestParam(value = "catCode", required = false) String catCode,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "12") int size,
        @RequestParam(value = "sort", required = false) String sort) {
        return Result.ok(service.list(principal(request),
            new AssetQuery(name, status, tableType, catCode, page, size, sort)));
    }

    @PostMapping
    public Result<List<Id>> register(HttpServletRequest request, @Valid @RequestBody RegisterInput input) {
        return Result.ok(service.register(principal(request), input));
    }

    @GetMapping("/{id}")
    public Result<Asset> get(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.get(principal(request), id));
    }

    @PutMapping("/{id}")
    public Result<Void> update(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody AssetInput input) {
        service.update(principal(request), id, input);
        return Result.ok(null);
    }

    @GetMapping("/{id}/columns")
    public Result<List<AssetColumn>> columns(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.columns(principal(request), id));
    }

    @PostMapping("/{id}/preview")
    public Result<AssetService.Preview> preview(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody ProjectBody body) {
        return Result.ok(service.preview(principal(request), id, Long.parseLong(body.projectId())));
    }

    @PostMapping("/query")
    public Result<QueryResult> query(HttpServletRequest request, @Valid @RequestBody QueryBody body) {
        return Result.ok(QueryResult.of(service.query(principal(request), Long.parseLong(body.projectId()),
            Long.parseLong(body.datasourceId()), body.statement(), body.maxRows() == null ? 200 : body.maxRows())));
    }

    /** One hop each way for the asset's table; the page tab itself lands with the first lineage source. */
    @GetMapping("/{id}/lineage")
    public Result<Lineage> lineage(HttpServletRequest request, @PathVariable("id") long id,
        @RequestParam("projectId") long projectId) {
        return Result.ok(lineage.lineage(principal(request), id, projectId));
    }

    public record ProjectBody(String projectId) {}

    public record QueryBody(String projectId, String datasourceId, String statement, Integer maxRows) {}

    @PatchMapping("/columns/{columnId}")
    public Result<Void> updateColumn(HttpServletRequest request, @PathVariable("columnId") long columnId,
        @Valid @RequestBody ColumnInput input) {
        service.updateColumn(principal(request), columnId, input);
        return Result.ok(null);
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
