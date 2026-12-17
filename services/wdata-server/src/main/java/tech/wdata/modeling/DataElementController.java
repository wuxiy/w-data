package tech.wdata.modeling;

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
import tech.wdata.modeling.ModelingModels.CodeInput;
import tech.wdata.modeling.ModelingModels.CodeMap;
import tech.wdata.modeling.ModelingModels.CodeMapInput;
import tech.wdata.modeling.ModelingModels.CodeRow;
import tech.wdata.modeling.ModelingModels.DataElement;
import tech.wdata.modeling.ModelingModels.DataElementInput;
import tech.wdata.modeling.ModelingModels.DataElementQuery;
import tech.wdata.modeling.ModelingModels.Id;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/** Data elements and code tables. The dictionary and mapping endpoints carry no permission strings of their
 * own (qData hides those menus): reading needs dp:dataElem:query, writing dp:dataElem:edit. */
@RestController
@RequestMapping("/wdata/modeling")
public class DataElementController {
    private final DataElementService elements;
    private final DataElementCodeService codes;

    public DataElementController(DataElementService elements, DataElementCodeService codes) {
        this.elements = elements;
        this.codes = codes;
    }

    @GetMapping("/data-elements")
    public Result<Page<DataElement>> dataElements(HttpServletRequest request,
        @RequestParam(value = "name", required = false) String name,
        @RequestParam(value = "engName", required = false) String engName,
        @RequestParam(value = "type", required = false) String type,
        @RequestParam(value = "catCode", required = false) String catCode,
        @RequestParam(value = "status", required = false) String status,
        @RequestParam(value = "page", defaultValue = "1") int page,
        @RequestParam(value = "size", defaultValue = "10") int size,
        @RequestParam(value = "sort", required = false) String sort) {
        return Result.ok(elements.list(principal(request),
            new DataElementQuery(name, engName, type, catCode, status, page, size, sort)));
    }

    @GetMapping("/data-elements/{id}")
    public Result<DataElement> dataElement(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(elements.get(principal(request), id));
    }

    @PostMapping("/data-elements")
    public Result<Id> createDataElement(HttpServletRequest request, @Valid @RequestBody DataElementInput input) {
        return Result.ok(new Id(Long.toString(elements.create(principal(request), input))));
    }

    @PutMapping("/data-elements/{id}")
    public Result<Void> updateDataElement(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody DataElementInput input) {
        elements.update(principal(request), id, input);
        return Result.ok(null);
    }

    @PatchMapping("/data-elements/{id}/status")
    public Result<Void> changeDataElementStatus(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody StatusInput input) {
        elements.changeStatus(principal(request), id, input);
        return Result.ok(null);
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/data-elements/{id}")
    public Result<Void> deleteDataElement(HttpServletRequest request, @PathVariable("id") long id) {
        elements.delete(principal(request), id);
        return Result.ok(null);
    }

    @GetMapping("/data-elements/{id}/codes")
    public Result<List<CodeRow>> codes(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(codes.codes(principal(request), id));
    }

    @PostMapping("/data-elements/{id}/codes")
    public Result<Id> addCode(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody CodeInput input) {
        return Result.ok(new Id(Long.toString(codes.addCode(principal(request), id, input))));
    }

    @PutMapping("/data-elements/{id}/codes/{codeId}")
    public Result<Void> updateCode(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("codeId") long codeId, @Valid @RequestBody CodeInput input) {
        codes.updateCode(principal(request), id, codeId, input);
        return Result.ok(null);
    }

    @DeleteMapping("/data-elements/{id}/codes/{codeId}")
    public Result<Void> deleteCode(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("codeId") long codeId) {
        codes.deleteCode(principal(request), id, codeId);
        return Result.ok(null);
    }

    @GetMapping("/data-elements/{id}/code-maps")
    public Result<List<CodeMap>> codeMaps(HttpServletRequest request, @PathVariable("id") long id) {
        return Result.ok(codes.maps(principal(request), id));
    }

    @PostMapping("/data-elements/{id}/code-maps")
    public Result<Id> addCodeMap(HttpServletRequest request, @PathVariable("id") long id,
        @Valid @RequestBody CodeMapInput input) {
        return Result.ok(new Id(Long.toString(codes.addMap(principal(request), id, input))));
    }

    @PutMapping("/data-elements/{id}/code-maps/{mapId}")
    public Result<Void> updateCodeMap(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("mapId") long mapId, @Valid @RequestBody CodeMapInput input) {
        codes.updateMap(principal(request), id, mapId, input);
        return Result.ok(null);
    }

    @DeleteMapping("/data-elements/{id}/code-maps/{mapId}")
    public Result<Void> deleteCodeMap(HttpServletRequest request, @PathVariable("id") long id,
        @PathVariable("mapId") long mapId) {
        codes.deleteMap(principal(request), id, mapId);
        return Result.ok(null);
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
