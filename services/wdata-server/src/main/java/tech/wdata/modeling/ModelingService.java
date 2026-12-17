package tech.wdata.modeling;

import java.util.List;
import org.springframework.stereotype.Service;
import tech.wdata.security.IdentityClient.Principal;

/** Warehouse-modeling domain: data layers, themes, standards, and logical models. */
@Service
public class ModelingService {
    public List<Object> dataLayers(Principal principal) {
        principal.require("dm:dataLayer:list");
        return List.of();
    }
}
