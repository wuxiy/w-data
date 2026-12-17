package tech.wdata.modeling;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tech.wdata.project.ProjectModels.Result;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

@RestController
@RequestMapping("/wdata/modeling")
public class ModelingController {
    private final ModelingService service;

    public ModelingController(ModelingService service) { this.service = service; }

    @GetMapping("/data-layers")
    public Result<List<Object>> dataLayers(HttpServletRequest request) {
        return Result.ok(service.dataLayers(principal(request)));
    }

    private static Principal principal(HttpServletRequest request) {
        return (Principal) request.getAttribute(IdentityFilter.PRINCIPAL);
    }
}
