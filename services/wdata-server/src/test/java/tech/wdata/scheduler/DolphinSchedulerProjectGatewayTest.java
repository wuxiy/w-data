package tech.wdata.scheduler;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class DolphinSchedulerProjectGatewayTest {
    private HttpServer server;
    private DolphinSchedulerProjectGateway gateway;
    private final AtomicReference<String> token = new AtomicReference<>();
    private final AtomicReference<String> form = new AtomicReference<>();
    private final AtomicInteger pageCalls = new AtomicInteger();
    private boolean inconsistentPage;
    private boolean unauthorized;

    @BeforeEach
    void setup() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/dolphinscheduler/projects", this::handle);
        server.start();
        gateway = new DolphinSchedulerProjectGateway("http://127.0.0.1:" + server.getAddress().getPort()
            + "/dolphinscheduler", "test-token", "test-ds");
    }

    @AfterEach
    void cleanup() { server.stop(0); }

    @Test
    void createsWithFormAndReadsLargeCodeWithoutLosingPrecision() {
        var created = gateway.create("wd-example", "wdata-project:test");
        assertEquals("9223372036854775806", created.code());
        assertEquals("wd-example", created.name());
        assertEquals("test-token", token.get());
        assertTrue(form.get().contains("projectName=wd-example"));
        assertTrue(form.get().contains("description=wdata-project%3Atest"));
        assertEquals(created, gateway.get(created.code()));
    }

    @Test
    void readsEveryPageAndKeepsOnlyExactNames() {
        var found = gateway.find("wd-example");
        assertEquals(2, pageCalls.get());
        assertEquals(1, found.size());
        assertEquals("9223372036854775806", found.get(0).code());
        assertEquals("wdata-project:test", found.get(0).description());
    }

    @Test
    void refusesInconsistentPagesAndUnauthorizedSearch() {
        inconsistentPage = true;
        assertThrows(RuntimeException.class, () -> gateway.find("wd-example"));
        unauthorized = true;
        assertThrows(RuntimeException.class, () -> gateway.find("wd-example"));
    }

    private void handle(HttpExchange exchange) throws IOException {
        token.set(exchange.getRequestHeaders().getFirst("token"));
        if (unauthorized) {
            respond(exchange, 401, "{}");
            return;
        }
        if ("POST".equals(exchange.getRequestMethod())) {
            form.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            respond(exchange, 201, "{\"code\":0,\"data\":" + project() + "}");
            return;
        }
        if (exchange.getRequestURI().getPath().endsWith("/9223372036854775806")) {
            respond(exchange, 200, "{\"code\":0,\"data\":" + project() + "}");
            return;
        }
        int page = exchange.getRequestURI().getRawQuery().contains("pageNo=2") ? 2 : 1;
        pageCalls.incrementAndGet();
        List<String> entries = new ArrayList<>();
        if (page == 1) {
            for (int i = 0; i < 100; i++) {
                entries.add("{\"code\":" + (i + 1) + ",\"name\":\"wd-example-extra\",\"description\":null}");
            }
        } else {
            entries.add(project());
        }
        int total = inconsistentPage && page == 2 ? 102 : 101;
        respond(exchange, 200, "{\"code\":0,\"data\":{\"currentPage\":" + page + ",\"total\":"
            + total + ",\"totalList\":[" + String.join(",", entries) + "]}}");
    }

    private static String project() {
        return "{\"code\":9223372036854775806,\"name\":\"wd-example\","
            + "\"description\":\"wdata-project:test\",\"userName\":\"test\"}";
    }

    private static void respond(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (var output = exchange.getResponseBody()) { output.write(bytes); }
    }
}
