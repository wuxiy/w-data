import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Executors;

/** Disposable experiment: this is not an implementation of w-data authentication. */
public final class RegistrationServer {
    private static final long JOB_BASE = 8_000_000_000_000_000_000L;
    private static final String DB_URL = requiredEnv("POC_DB_URL");
    private static final String DB_USER = requiredEnv("POC_DB_USER");
    private static final String DB_PASSWORD = requiredEnv("POC_DB_PASSWORD");
    private static final String TOKEN = requiredEnv("POC_BRIDGE_TOKEN");

    private RegistrationServer() {}

    public static void main(String[] args) throws Exception {
        Class.forName("org.postgresql.Driver");
        try (Connection conn = connection(); Statement statement = conn.createStatement()) {
            statement.execute("CREATE TABLE IF NOT EXISTS registrations ("
                    + "task_id INTEGER PRIMARY KEY, workflow_id INTEGER NOT NULL, "
                    + "job_id BIGINT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now())");
        }
        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", 18081), 16);
        server.createContext("/health", exchange -> respond(exchange, 200, "ok\n"));
        server.createContext("/register", RegistrationServer::register);
        server.createContext("/lookup", RegistrationServer::lookup);
        server.setExecutor(Executors.newFixedThreadPool(6));
        server.start();
        System.out.println("POC registration service listening on 18081");
    }

    private static void register(HttpExchange exchange) throws IOException {
        if (!"POST".equals(exchange.getRequestMethod())) {
            respond(exchange, 405, "method not allowed\n");
            return;
        }
        if (!authorized(exchange)) return;
        byte[] body = exchange.getRequestBody().readNBytes(4097);
        if (body.length > 4096) {
            respond(exchange, 413, "request too large\n");
            return;
        }
        try {
            Map<String, String> fields = parseForm(new String(body, StandardCharsets.UTF_8));
            int workflowId = positiveId(fields.get("workflow"));
            int taskId = positiveId(fields.get("task"));
            long jobId = Math.addExact(JOB_BASE, taskId);
            boolean inserted;
            try (Connection conn = connection()) {
                conn.setAutoCommit(false);
                try (PreparedStatement insert = conn.prepareStatement(
                        "INSERT INTO registrations(task_id, workflow_id, job_id) VALUES (?, ?, ?) "
                                + "ON CONFLICT DO NOTHING RETURNING task_id")) {
                    insert.setInt(1, taskId);
                    insert.setInt(2, workflowId);
                    insert.setLong(3, jobId);
                    try (ResultSet rs = insert.executeQuery()) {
                        inserted = rs.next();
                    }
                }
                conn.commit();
            }
            if (!inserted) {
                System.out.println("registration denied duplicate task=" + taskId);
                respond(exchange, 409, "duplicate: no new permit\n");
                return;
            }
            System.out.println("registration stored task=" + taskId + " job=" + jobId);
            if ("drop".equals(fields.get("mode"))) {
                // Fault injection: commit succeeded but the response is never delivered.
                exchange.close();
                return;
            }
            respond(exchange, 200, Long.toString(jobId) + "\n");
        } catch (IllegalArgumentException | ArithmeticException ex) {
            respond(exchange, 400, "invalid IDs\n");
        } catch (Exception ex) {
            System.err.println("registration failed: " + ex.getClass().getSimpleName());
            respond(exchange, 503, "registration unavailable\n");
        }
    }

    private static void lookup(HttpExchange exchange) throws IOException {
        if (!"GET".equals(exchange.getRequestMethod())) {
            respond(exchange, 405, "method not allowed\n");
            return;
        }
        if (!authorized(exchange)) return;
        try {
            int taskId = positiveId(parseForm(exchange.getRequestURI().getRawQuery()).get("task"));
            try (Connection conn = connection(); PreparedStatement query = conn.prepareStatement(
                    "SELECT workflow_id, job_id FROM registrations WHERE task_id = ?")) {
                query.setInt(1, taskId);
                try (ResultSet rs = query.executeQuery()) {
                    if (rs.next()) {
                        respond(exchange, 200, "workflow=" + rs.getInt(1) + " task=" + taskId
                                + " job=" + rs.getLong(2) + "\n");
                    } else {
                        respond(exchange, 404, "not found\n");
                    }
                }
            }
        } catch (IllegalArgumentException ex) {
            respond(exchange, 400, "invalid ID\n");
        } catch (Exception ex) {
            System.err.println("lookup failed: " + ex.getClass().getSimpleName());
            respond(exchange, 503, "lookup unavailable\n");
        }
    }

    private static boolean authorized(HttpExchange exchange) throws IOException {
        String actual = exchange.getRequestHeaders().getFirst("X-POC-Token");
        if (actual == null || !MessageDigest.isEqual(TOKEN.getBytes(StandardCharsets.UTF_8),
                actual.getBytes(StandardCharsets.UTF_8))) {
            respond(exchange, 401, "unauthorized\n");
            return false;
        }
        return true;
    }

    private static Map<String, String> parseForm(String form) {
        Map<String, String> values = new HashMap<>();
        if (form == null || form.isEmpty()) return values;
        for (String entry : form.split("&")) {
            String[] pair = entry.split("=", 2);
            String key = URLDecoder.decode(pair[0], StandardCharsets.UTF_8);
            String value = pair.length == 2 ? URLDecoder.decode(pair[1], StandardCharsets.UTF_8) : "";
            if (values.putIfAbsent(key, value) != null) throw new IllegalArgumentException("duplicate field");
        }
        return values;
    }

    private static int positiveId(String value) {
        int id = Integer.parseInt(value);
        if (id <= 0) throw new IllegalArgumentException("non-positive ID");
        return id;
    }

    private static Connection connection() throws Exception {
        return DriverManager.getConnection(DB_URL, DB_USER, DB_PASSWORD);
    }

    private static String requiredEnv(String key) {
        String value = System.getenv(key);
        if (value == null || value.isEmpty()) throw new IllegalStateException("missing " + key);
        return value;
    }

    private static void respond(HttpExchange exchange, int code, String body) throws IOException {
        byte[] data = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
        exchange.sendResponseHeaders(code, data.length);
        try (var response = exchange.getResponseBody()) {
            response.write(data);
        }
    }
}
