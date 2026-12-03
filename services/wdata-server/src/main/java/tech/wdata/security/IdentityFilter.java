package tech.wdata.security;

import java.io.IOException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.server.ResponseStatusException;

@Component
public class IdentityFilter extends OncePerRequestFilter {
    public static final String PRINCIPAL = IdentityFilter.class.getName() + ".principal";
    private final IdentityClient identityClient;

    public IdentityFilter(IdentityClient identityClient) {
        this.identityClient = identityClient;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
        FilterChain chain) throws ServletException, IOException {
        try {
            request.setAttribute(PRINCIPAL, identityClient.verify(request.getHeader("Authorization"),
                request.getHeader("X-Tenant-Id")));
        } catch (ResponseStatusException ex) {
            response.setStatus(ex.getStatusCode().value());
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"success\":false,\"code\":\"IDENTITY_DENIED\","
                + "\"msg\":\"身份验证失败或身份服务不可用\"}");
            return;
        }
        response.setHeader("Cache-Control", "no-store");
        chain.doFilter(request, response);
    }
}
