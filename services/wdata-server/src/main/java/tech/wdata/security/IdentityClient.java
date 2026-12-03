package tech.wdata.security;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

@Component
public class IdentityClient {
    private final RestClient client;

    public IdentityClient(@Value("${wdata.identity.base-url}") URI baseUrl) {
        if (!Set.of("http", "https").contains(baseUrl.getScheme()) || baseUrl.getHost() == null
            || baseUrl.getUserInfo() != null || baseUrl.getQuery() != null
            || baseUrl.getFragment() != null) {
            throw new IllegalArgumentException("Invalid identity service URL");
        }
        HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NEVER).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofSeconds(5));
        client = RestClient.builder().baseUrl(baseUrl.toString()).requestFactory(factory).build();
    }

    public Principal verify(String authorization, String tenantHeader) {
        if (authorization == null || !authorization.startsWith("Bearer ")
            || authorization.length() > 8192 || tenantHeader == null
            || !tenantHeader.matches("[0-9]{1,19}")) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "登录状态无效");
        }
        Envelope<Identity> envelope = get("/wdata-identity/me", authorization, tenantHeader,
            IdentityEnvelope.class);
        Identity value = envelope.data();
        try {
            long tenant = Long.parseLong(tenantHeader);
            if (value == null || Long.parseLong(value.tenantId()) != tenant || tenant < 0
                || Long.parseLong(value.id()) <= 0 || value.username() == null
                || value.permissions() == null) {
                throw new IllegalArgumentException();
            }
            return new Principal(Long.parseLong(value.id()), tenant, value.username(),
                value.superAdmin(), Set.copyOf(value.permissions()), authorization, tenantHeader);
        } catch (IllegalArgumentException | NullPointerException ex) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无法确认当前租户身份");
        }
    }

    public Person getUser(Principal principal, long id) {
        Person value = get("/wdata-identity/users/" + id, principal.authorization(),
            principal.tenantHeader(), PersonEnvelope.class).data();
        if (value == null || !Long.toString(id).equals(value.id())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "用户不存在或已停用");
        }
        return value;
    }

    private <T, E extends Envelope<T>> E get(String path, String auth, String tenant, Class<E> type) {
        try {
            E response = client.get().uri(path).header("Authorization", auth)
                .header("X-Tenant-Id", tenant).retrieve().body(type);
            if (response == null || !response.success()) {
                if (path.startsWith("/wdata-identity/users/")) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "用户不存在或已停用");
                }
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "身份校验失败");
            }
            return response;
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 401 || ex.getStatusCode().value() == 403) {
                throw new ResponseStatusException(HttpStatus.valueOf(ex.getStatusCode().value()),
                    "身份或权限已失效");
            }
            if (ex.getStatusCode().value() == 404 && path.startsWith("/wdata-identity/users/")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "用户不存在或已停用");
            }
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "身份服务不可用");
        } catch (RestClientException ex) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "身份服务不可用");
        }
    }

    public interface Envelope<T> { boolean success(); T data(); }
    public record IdentityEnvelope(boolean success, Identity data) implements Envelope<Identity> {}
    public record PersonEnvelope(boolean success, Person data) implements Envelope<Person> {}
    public record Identity(String id, String tenantId, String username, boolean superAdmin,
        Set<String> permissions) {}
    public record Person(String id, String username, String nickname, String phone) {}
    public record Principal(long userId, long tenantId, String username, boolean superAdmin,
        Set<String> permissions, String authorization, String tenantHeader) {
        public void require(String permission) {
            if (!superAdmin && !permissions.contains("*:*:*") && !permissions.contains(permission)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "没有操作权限");
            }
        }
    }
}
