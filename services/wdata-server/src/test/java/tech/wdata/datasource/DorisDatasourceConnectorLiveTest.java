package tech.wdata.datasource;

import java.net.ServerSocket;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIf;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;

import static org.junit.jupiter.api.Assertions.*;

/** Requires the disposable Doris stack; missing configuration fails instead of skipping. */
@EnabledIf("enabled")
class DorisDatasourceConnectorLiveTest {
    static boolean enabled() {
        String selection = System.getProperty("test", "");
        return selection.contains("DorisDatasourceConnectorLiveTest")
            || System.getenv().keySet().stream().anyMatch(key -> key.startsWith("WDATA_E2E_DORIS_") || key.equals("WDATA_DORIS_STACK_ID"));
    }
    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated Doris environment: " + name);
        return value;
    }
    private ConnectionInfo info() {
        assertFalse(required("WDATA_DORIS_STACK_ID").isBlank());
        String host = required("WDATA_E2E_DORIS_HOST");
        assertEquals("127.0.0.1", host);
        return new ConnectionInfo(host, Integer.parseInt(required("WDATA_E2E_DORIS_PORT")),
            required("WDATA_E2E_DORIS_DATABASE"), required("WDATA_E2E_DORIS_USERNAME"), "disable");
    }
    private DorisDatasourceConnector connector(ConnectionInfo info) {
        return new DorisDatasourceConnector(new PgDatasourceConnector(info.host() + ":" + info.port()));
    }
    @Test void connectionAndMetadata() {
        ConnectionInfo info = info(); String password = required("WDATA_E2E_DORIS_PASSWORD");
        DorisDatasourceConnector connector = connector(info);
        connector.test(info, password);
        assertEquals(List.of(info.database()), connector.schemas(info, password));
        List<String> tables = connector.tables(info, password, info.database()).stream().map(t -> t.name()).toList();
        assertTrue(tables.contains("doris_orders"));
        assertFalse(tables.contains("doris_hidden"));
        assertFalse(tables.contains("doris_summary"));
        List<ColumnInfo> columns = connector.columns(info, password, info.database(), "doris_orders");
        assertEquals(List.of("doris_id", "doris_tag"), columns.stream().map(ColumnInfo::name).toList());
        assertTrue(columns.stream().allMatch(c -> c.primaryKey() == null));
        assertEquals(columns, connector.columns(info, password, info.database(), "doris_orders"));
        assertTrue(connector.columns(info, password, info.database(), "doris_hidden").isEmpty());
        assertTrue(connector.columns(info, password, info.database(), "doris_summary").isEmpty());
    }
    @Test void failureDoesNotLeakCredentials() {
        ConnectionInfo info = info(); String password = required("WDATA_E2E_DORIS_PASSWORD");
        DorisDatasourceConnector connector = connector(info);
        ResponseStatusException bad = assertThrows(ResponseStatusException.class, () -> connector.test(info, password + "-invalid"));
        assertEquals(502, bad.getStatusCode().value());
        assertFalse(bad.toString().contains(password));
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> connector.tables(info, password, "other-database")).getStatusCode().value());
    }
    @Test void distinctCatalogsAndQuotedTableNames() {
        ConnectionInfo original = info(); String password = required("WDATA_E2E_DORIS_PASSWORD");
        String alternate = required("WDATA_E2E_DORIS_ALT_DATABASE");
        assertTrue(alternate.contains("-"));
        ConnectionInfo alt = new ConnectionInfo(original.host(), original.port(), alternate,
            original.username(), original.sslMode());
        DorisDatasourceConnector connector = connector(original);
        assertEquals(List.of("alt_id", "alt_value"), connector.columns(alt, password, alternate, "doris_orders")
            .stream().map(ColumnInfo::name).toList());
        assertEquals(List.of("quoted_id", "quoted_value"), connector.columns(original, password,
            original.database(), "doris`quoted").stream().map(ColumnInfo::name).toList());
        assertTrue(connector.columns(original, password, original.database(), "not_existing").isEmpty());
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> connector.tables(original, password, alternate)).getStatusCode().value());
    }
    @Test void requiredTlsDoesNotFallBack() {
        ConnectionInfo i = info();
        ConnectionInfo tls = new ConnectionInfo(i.host(), i.port(), i.database(), i.username(), "require");
        assertEquals(502, assertThrows(ResponseStatusException.class,
            () -> connector(i).test(tls, required("WDATA_E2E_DORIS_PASSWORD"))).getStatusCode().value());
    }
    @Test void verifyFullDoesNotFallBack() {
        ConnectionInfo i = info();
        ConnectionInfo tls = new ConnectionInfo(i.host(), i.port(), i.database(), i.username(), "verify-full");
        assertEquals(502, assertThrows(ResponseStatusException.class,
            () -> connector(i).test(tls, required("WDATA_E2E_DORIS_PASSWORD"))).getStatusCode().value());
    }
    @Test void restrictedAccountCannotWrite() throws Exception {
        ConnectionInfo i = info();
        com.mysql.cj.jdbc.MysqlDataSource source = new com.mysql.cj.jdbc.MysqlDataSource();
        source.setServerName(i.host()); source.setPortNumber(i.port()); source.setDatabaseName(i.database());
        source.setSslMode("DISABLED"); source.setSocketTimeout(5000); source.setConnectTimeout(3000);
        try (java.sql.Connection c = source.getConnection(i.username(), required("WDATA_E2E_DORIS_PASSWORD"));
             java.sql.Statement statement = c.createStatement()) {
            assertThrows(java.sql.SQLException.class,
                () -> statement.execute("INSERT INTO `doris_orders` (`doris_id`, `doris_tag`) VALUES (99, 'synthetic')"));
        }
    }
    @Test void unreachableEndpointFails() throws Exception {
        ConnectionInfo i = info(); int port;
        try (ServerSocket socket = new ServerSocket(0, 1, java.net.InetAddress.getByName("127.0.0.1"))) { port = socket.getLocalPort(); }
        ConnectionInfo unreachable = new ConnectionInfo(i.host(), port, i.database(), i.username(), "disable");
        assertEquals(502, assertThrows(ResponseStatusException.class,
            () -> connector(unreachable).test(unreachable, required("WDATA_E2E_DORIS_PASSWORD"))).getStatusCode().value());
    }
}
