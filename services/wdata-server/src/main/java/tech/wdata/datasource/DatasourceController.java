package tech.wdata.datasource;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.datasource.DatasourceModels.Datasource;
import tech.wdata.datasource.DatasourceModels.Id;
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.datasource.DatasourceModels.ListQuery;
import tech.wdata.datasource.DatasourceModels.Page;
import tech.wdata.datasource.DatasourceModels.StatusInput;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.datasource.PgDatasourceConnector.TableInfo;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

@RestController
@RequestMapping("/wdata/datasources")
public class DatasourceController {
    private final DatasourceService service;

    public DatasourceController(DatasourceService service) { this.service = service; }

    @GetMapping
    public Result<Page<Datasource>> list(HttpServletRequest request,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "datasourceType", required = false) String type,
        @RequestParam(value = "ip", required = false) String ip,
        @RequestParam(value = "port", required = false) String port,
        @RequestParam(value = "description", required = false) String description,
        @RequestParam(value = "createTime", required = false) String createTime,
        @RequestParam(value = "ids", required = false) String ids,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size,
        @RequestParam(value = "sort", required = false) String sort) {
        return Result.ok(service.list(principal(request),
            new ListQuery(name, type, ip, port, description, createTime, ids, page, size, sort)));
    }

    @GetMapping("/{id}")
    public Result<Datasource> get(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(service.get(principal(request), id));
    }

    @PostMapping
    public Result<Id> create(HttpServletRequest request, @Valid @RequestBody Input input) {
        return Result.ok(new Id(service.create(principal(request), input)));
    }

    @PutMapping("/{id}")
    public Result<Void> update(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody Input input) {
        service.update(principal(request), id, input);
        return Result.ok(null);
    }

    @DeleteMapping("/{ids}")
    public Result<Void> delete(HttpServletRequest request, @PathVariable("ids") String ids) {
        service.delete(principal(request), ids);
        return Result.ok(null);
    }

    @PatchMapping("/{id}/status")
    public Result<Void> changeStatus(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody StatusInput input) {
        service.changeStatus(principal(request), id, input.validFlag());
        return Result.ok(null);
    }

    @PostMapping("/test")
    public Result<Void> test(HttpServletRequest request, @Valid @RequestBody Input input) {
        service.test(principal(request), input);
        return Result.ok(null);
    }

    @GetMapping("/{id}/schemas")
    public Result<List<String>> schemas(HttpServletRequest request, @PathVariable("id") long id,
        @RequestParam("projectId") long projectId) {
        return Result.ok(service.schemas(principal(request), projectId, id));
    }

    @GetMapping("/{id}/tables")
    public Result<List<TableInfo>> tables(HttpServletRequest request, @PathVariable("id") long id,
        @RequestParam("projectId") long projectId, @RequestParam("schema") String schema) {
        return Result.ok(service.tables(principal(request), projectId, id, schema));
    }

    @GetMapping("/{id}/columns")
    public Result<List<ColumnInfo>> columns(HttpServletRequest request, @PathVariable("id") long id,
        @RequestParam("projectId") long projectId, @RequestParam("schema") String schema,
        @RequestParam("table") String table) {
        return Result.ok(service.columns(principal(request), projectId, id, schema, table));
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
