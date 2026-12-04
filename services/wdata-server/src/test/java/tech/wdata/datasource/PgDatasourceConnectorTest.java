package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.AdditionalMatchers.aryEq;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;
import tech.wdata.datasource.PgDatasourceConnector.TableInfo;

class PgDatasourceConnectorTest {
    private static ConnectionInfo info(String host, int port) {
        return new ConnectionInfo(host, port, "fixture_db", "fixture_user", "disable");
    }

    @Test
    void deniesUnlistedOrMalformedTargetsBeforeOpeningAnyConnection() {
        AtomicInteger attempts = new AtomicInteger();
        PgDatasourceConnector connector = new PgDatasourceConnector("db.example:5432", (info, password) -> {
            attempts.incrementAndGet();
            throw new SQLException();
        });
        assertEquals(403, status(() -> connector.test(info("other.example", 5432), "password")));
        assertEquals(403, status(() -> connector.test(info("db.example", 5433), "password")));
        assertEquals(400, status(() -> connector.test(info("db.example,other.example", 5432), "password")));
        assertEquals(400, status(() -> connector.test(info("db.example?x=y", 5432), "password")));
        assertEquals(400, status(() -> connector.test(info("127.1", 5432), "password")));
        assertEquals(400, status(() -> connector.test(new ConnectionInfo("db.example", 5432, "db", "user", null), "x")));
        assertEquals(400, status(() -> connector.test(new ConnectionInfo("db.example", 5432, "db", "user", "prefer"), "x")));
        assertEquals(400, status(() -> connector.test(new ConnectionInfo("db.example", 5432, "db\n", "user", "disable"), "x")));
        assertEquals(0, attempts.get());
        assertThrows(IllegalArgumentException.class, () -> new PgDatasourceConnector("db.example"));
        assertEquals(403, status(() -> new PgDatasourceConnector("").test(info("db.example", 5432), "x")));
    }

    @Test
    void usesCaseInsensitiveDnsAndIpv6ExactHostPortMatching() {
        PgDatasourceConnector dns = new PgDatasourceConnector("DB.EXAMPLE:5432", (info, password) -> {
            assertEquals("db.example", info.host());
            throw new SQLException();
        });
        assertEquals(502, status(() -> dns.test(info("db.example", 5432), "x")));
        PgDatasourceConnector ipv6 = new PgDatasourceConnector("[::1]:5432", (info, password) -> {
            assertTrue(info.host().contains(":"));
            throw new SQLException();
        });
        assertEquals(502, status(() -> ipv6.test(info("::1", 5432), "x")));
        assertEquals(403, status(() -> ipv6.test(info("::2", 5432), "x")));
    }

    @Test
    void sanitizesDriverErrorsIncludingCredentialAndEndpoint() {
        PgDatasourceConnector connector = new PgDatasourceConnector("127.0.0.1:5432", (info, password) -> {
            throw new SQLException("sensitive-username sensitive-password 127.0.0.1");
        });
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> connector.test(new ConnectionInfo("127.0.0.1", 5432, "db", "sensitive-username", "disable"),
                "sensitive-password"));
        assertEquals(502, ex.getStatusCode().value());
        assertFalse(ex.toString().contains("sensitive-username"));
        assertFalse(ex.toString().contains("sensitive-password"));
        assertFalse(ex.toString().contains("127.0.0.1"));
        assertNull(ex.getCause());
    }

    @Test
    void metadataEscapesWildcardsAndRejectsRowsForOtherTables() throws SQLException {
        String schema = "s_%";
        String table = "t\\%_";
        Connection connection = mock(Connection.class);
        DatabaseMetaData metadata = mock(DatabaseMetaData.class);
        ResultSet tables = mock(ResultSet.class);
        ResultSet keys = mock(ResultSet.class);
        ResultSet columns = mock(ResultSet.class);
        when(connection.getMetaData()).thenReturn(metadata);
        when(metadata.getSearchStringEscape()).thenReturn("\\");
        when(metadata.getTables(isNull(), eq("s\\_\\%"), isNull(), aryEq(new String[] {"TABLE"})))
            .thenReturn(tables);
        when(tables.next()).thenReturn(true, true, true, true, false);
        when(tables.getString("TABLE_SCHEM")).thenReturn(schema, schema, "other", schema);
        when(tables.getString("TABLE_NAME")).thenReturn(table, "alpha");
        when(tables.getString("TABLE_TYPE")).thenReturn("TABLE", "TABLE", "VIEW");
        when(metadata.getPrimaryKeys(null, schema, table)).thenReturn(keys);
        when(keys.next()).thenReturn(true, false);
        when(keys.getString("TABLE_SCHEM")).thenReturn(schema);
        when(keys.getString("TABLE_NAME")).thenReturn(table);
        when(keys.getString("COLUMN_NAME")).thenReturn("col_a");
        when(metadata.getColumns(null, "s\\_\\%", "t\\\\\\%\\_", null)).thenReturn(columns);
        when(columns.next()).thenReturn(true, true, true, false);
        when(columns.getString("TABLE_SCHEM")).thenReturn(schema, schema, schema);
        when(columns.getString("TABLE_NAME")).thenReturn(table, table, "different");
        when(columns.getString("COLUMN_NAME")).thenReturn("col_b", "col_a");
        when(columns.getString("TYPE_NAME")).thenReturn("numeric");
        when(columns.getString("COLUMN_DEF")).thenReturn("0");
        when(columns.getInt("COLUMN_SIZE")).thenReturn(12);
        when(columns.getInt("DECIMAL_DIGITS")).thenReturn(2);
        when(columns.getInt("NULLABLE")).thenReturn(DatabaseMetaData.columnNoNulls);
        when(columns.getInt("ORDINAL_POSITION")).thenReturn(2, 1);
        PgDatasourceConnector connector = new PgDatasourceConnector("localhost:5432", (i, p) -> connection);
        List<TableInfo> tableResults = connector.tables(info("localhost", 5432), "x", schema);
        assertEquals(List.of(new TableInfo("alpha", "TABLE", null), new TableInfo(table, "TABLE", null)), tableResults);
        List<ColumnInfo> columnResults = connector.columns(info("localhost", 5432), "x", schema, table);
        assertEquals(List.of(new ColumnInfo("col_a", "numeric", 12, 2, false, null, true, 1, "0"),
            new ColumnInfo("col_b", "numeric", 12, 2, false, null, false, 2, "0")), columnResults);
        verify(metadata).getTables(isNull(), eq("s\\_\\%"), isNull(), aryEq(new String[] {"TABLE"}));
        verify(metadata).getColumns(null, "s\\_\\%", "t\\\\\\%\\_", null);
    }

    @Test
    void boundsConcurrentConnectionsAndReleasesPermits() throws Exception {
        CountDownLatch entered = new CountDownLatch(8);
        CountDownLatch release = new CountDownLatch(1);
        PgDatasourceConnector connector = new PgDatasourceConnector("localhost:5432", (i, p) -> {
            entered.countDown();
            try {
                if (!release.await(10, TimeUnit.SECONDS)) throw new SQLException("timeout");
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new SQLException("interrupted");
            }
            return validConnection();
        });
        ExecutorService executor = Executors.newFixedThreadPool(8);
        try {
            List<Future<?>> running = new ArrayList<>();
            for (int i = 0; i < 8; i++) running.add(executor.submit(() -> connector.test(info("localhost", 5432), "x")));
            assertTrue(entered.await(10, TimeUnit.SECONDS));
            assertEquals(503, status(() -> connector.test(info("localhost", 5432), "x")));
            release.countDown();
            for (Future<?> future : running) future.get(10, TimeUnit.SECONDS);
            connector.test(info("localhost", 5432), "x");
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }

    private static Connection validConnection() throws SQLException {
        Connection connection = mock(Connection.class);
        Statement statement = mock(Statement.class);
        ResultSet result = mock(ResultSet.class);
        when(connection.createStatement()).thenReturn(statement);
        when(statement.executeQuery(eq("SELECT 1"))).thenReturn(result);
        when(result.next()).thenReturn(true);
        when(result.getInt(1)).thenReturn(1);
        return connection;
    }

    private static int status(Runnable operation) {
        return assertThrows(ResponseStatusException.class, operation::run).getStatusCode().value();
    }
}
