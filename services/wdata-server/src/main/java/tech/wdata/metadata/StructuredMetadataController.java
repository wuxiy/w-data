package tech.wdata.metadata;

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
import java.util.List;
import tech.wdata.metadata.MetadataModels.DbTree;
import tech.wdata.metadata.MetadataModels.Id;
import tech.wdata.metadata.MetadataModels.Page;
import tech.wdata.metadata.MetadataModels.TableInfo;
import tech.wdata.metadata.MetadataModels.TableInput;
import tech.wdata.metadata.MetadataModels.TableQuery;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** Latest structured metadata (menu 2727): tree, list, manual registration, publish toggle. */
@RestController
@RequestMapping("/wdata/metadata")
public class StructuredMetadataController {
    private final StructuredMetadataService service;

    public StructuredMetadataController(StructuredMetadataService service) {
        this.service = service;
    }

    @GetMapping("/metadata-dbs")
    public Result<List<DbTree>> dbs(HttpServletRequest request) {
        return Result.ok(service.dbs(principal(request)));
    }

    @GetMapping("/metadata-tables")
    public Result<Page<TableInfo>> tables(HttpServletRequest request,
        @RequestParam(value = "dbId", required = false) String dbId,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "status", required = false) String status,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size,
        @RequestParam(value = "sort", required = false) String sort) {
        return Result.ok(service.tables(principal(request),
            new TableQuery(dbId, name, status, page, size, sort), false));
    }

    @PostMapping("/metadata-tables")
    public Result<Id> register(HttpServletRequest request, @Valid @RequestBody TableInput input) {
        return Result.ok(service.register(principal(request), input));
    }

    @PutMapping("/metadata-tables/{id}")
    public Result<Void> update(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody TableInput input) {
        service.update(principal(request), id, input);
        return Result.ok(null);
    }

    @PatchMapping("/metadata-tables/{id}/status")
    public Result<Void> changeStatus(HttpServletRequest request, @PathVariable("id") long id,
        @RequestParam("status") String status) {
        service.changeStatus(principal(request), id, status);
        return Result.ok(null);
    }

    @GetMapping("/metadata-tables/{id}")
    public Result<TableInfo> table(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.table(principal(request), id, false));
    }

    @GetMapping("/metadata-tables/{id}/columns")
    public Result<List<MetadataModels.ColumnInfo>> columns(HttpServletRequest request,
        @PathVariable("id") long id) {
        return Result.ok(service.columns(principal(request), id, false));
    }

    @GetMapping("/metadata-tables/{id}/versions")
    public Result<List<MetadataModels.TableLog>> versions(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.versions(principal(request), id, false));
    }

    @PatchMapping("/metadata-columns/{id}")
    public Result<Void> linkColumn(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody MetadataModels.ColumnLinkInput input) {
        service.linkColumn(principal(request), id, input.dataElemId());
        return Result.ok(null);
    }

    @GetMapping("/released-metadata-tables")
    public Result<Page<TableInfo>> releasedTables(HttpServletRequest request,
        @RequestParam(value = "dbId", required = false) String dbId,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size,
        @RequestParam(value = "sort", required = false) String sort) {
        return Result.ok(service.tables(principal(request), new TableQuery(dbId, name, null, page, size, sort), true));
    }

    @GetMapping("/released-metadata-tables/{id}")
    public Result<TableInfo> releasedTable(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.table(principal(request), id, true));
    }

    @GetMapping("/released-metadata-tables/{id}/columns")
    public Result<List<MetadataModels.ColumnInfo>> releasedColumns(HttpServletRequest request,
        @PathVariable("id") long id) {
        return Result.ok(service.columns(principal(request), id, true));
    }

    @GetMapping("/released-metadata-tables/{id}/versions")
    public Result<List<MetadataModels.TableLog>> releasedVersions(HttpServletRequest request,
        @PathVariable("id") long id) {
        return Result.ok(service.versions(principal(request), id, true));
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
