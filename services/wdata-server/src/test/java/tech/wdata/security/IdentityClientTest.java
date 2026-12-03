package tech.wdata.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class IdentityClientTest {
    private HttpServer server;
    private IdentityClient client;
    private final AtomicReference<String> body = new AtomicReference<>();
    private final AtomicInteger calls = new AtomicInteger();

    @BeforeEach
    void setUp() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/wdata-identity/me", exchange -> {
            calls.incrementAndGet();
            assertEquals("Bearer test-token", exchange.getRequestHeaders().getFirst("Authorization"));
            assertEquals("8", exchange.getRequestHeaders().getFirst("X-Tenant-Id"));
            byte[] bytes = body.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        client = new IdentityClient(URI.create("http://127.0.0.1:" + server.getAddress().getPort()));
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
    }

    @Test
    void checksTenantAndReadsPermissionsForEachRequest() {
        body.set("{\"success\":true,\"data\":{\"id\":\"7\",\"tenantId\":\"8\","
            + "\"username\":\"alice\",\"superAdmin\":false,\"permissions\":[\"att:project:list\"]}}");
        var principal = client.verify("Bearer test-token", "8");
        principal.require("att:project:list");
        assertEquals(7, principal.userId());
        body.set("{\"success\":true,\"data\":{\"id\":\"7\",\"tenantId\":\"8\","
            + "\"username\":\"alice\",\"superAdmin\":false,\"permissions\":[]}}");
        var afterRevocation = client.verify("Bearer test-token", "8");
        assertEquals(403, assertThrows(ResponseStatusException.class,
            () -> afterRevocation.require("att:project:list")).getStatusCode().value());
        assertEquals(2, calls.get());
    }

    @Test
    void rejectsWrongTenantAndFailedOrUnavailableIdentity() {
        body.set("{\"success\":true,\"data\":{\"id\":\"7\",\"tenantId\":\"9\","
            + "\"username\":\"alice\",\"superAdmin\":false,\"permissions\":[]}}");
        assertEquals(403, assertThrows(ResponseStatusException.class,
            () -> client.verify("Bearer test-token", "8")).getStatusCode().value());
        body.set("{\"success\":false}");
        assertEquals(403, assertThrows(ResponseStatusException.class,
            () -> client.verify("Bearer test-token", "8")).getStatusCode().value());
        assertEquals(401, assertThrows(ResponseStatusException.class,
            () -> client.verify(null, "8")).getStatusCode().value());
        server.stop(0);
        assertEquals(503, assertThrows(ResponseStatusException.class,
            () -> client.verify("Bearer test-token", "8")).getStatusCode().value());
        assertTrue(calls.get() >= 2);
    }
}
