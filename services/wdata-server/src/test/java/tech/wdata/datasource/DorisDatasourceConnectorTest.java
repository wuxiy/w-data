package tech.wdata.datasource;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class DorisDatasourceConnectorTest {
    private final ConnectionInfo info = new ConnectionInfo("localhost", 9030, "db", "reader", "disable");

    @Test void catalogAndTableMustMatchAndPrimaryKeyRemainsUnknown() throws Exception {
        Connection connection = mock(Connection.class);
        DatabaseMetaData metadata = mock(DatabaseMetaData.class);
        ResultSet tables = mock(ResultSet.class);
        ResultSet columns = mock(ResultSet.class);
        when(connection.getMetaData()).thenReturn(metadata);
        when(metadata.getSearchStringEscape()).thenReturn("\\");
        when(metadata.getTables(eq("db"), isNull(), eq("orders"), any())).thenReturn(tables);
        when(tables.next()).thenReturn(true, false);
        when(tables.getString("TABLE_CAT")).thenReturn("db");
        when(tables.getString("TABLE_TYPE")).thenReturn("TABLE");
        when(tables.getString("TABLE_NAME")).thenReturn("orders");
        when(metadata.getColumns("db", null, "orders", null)).thenReturn(columns);
        when(columns.next()).thenReturn(true, true, false);
        when(columns.getString("TABLE_CAT")).thenReturn("other", "db");
        when(columns.getString("TABLE_NAME")).thenReturn("orders");
        when(columns.getString("COLUMN_NAME")).thenReturn("id");
        when(columns.getString("TYPE_NAME")).thenReturn("INT");
        when(columns.getInt("NULLABLE")).thenReturn(DatabaseMetaData.columnNoNulls);
        when(columns.getInt("ORDINAL_POSITION")).thenReturn(1);
        DorisDatasourceConnector connector = new DorisDatasourceConnector(new PgDatasourceConnector("localhost:9030"),
            (i, password) -> connection);
        var result = connector.columns(info, "synthetic", "db", "orders");
        assertEquals(List.of("id"), result.stream().map(c -> c.name()).toList());
        assertNull(result.get(0).primaryKey());
        verify(connection).setReadOnly(true);
        verify(metadata, never()).getPrimaryKeys(any(), any(), any());
    }

    @Test void namespaceAndAllowListRejectBeforeConnection() {
        DorisDatasourceConnector connector = new DorisDatasourceConnector(new PgDatasourceConnector("localhost:9030"),
            (i, password) -> { throw new AssertionError("must not connect"); });
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> connector.tables(info, "synthetic", "other")).getStatusCode().value());
        ConnectionInfo outside = new ConnectionInfo("other.example", 9030, "db", "reader", "disable");
        assertEquals(403, assertThrows(ResponseStatusException.class,
            () -> connector.tables(outside, "synthetic", "db")).getStatusCode().value());
    }

    @Test void connectorFailureIsSanitized() {
        String secret = "synthetic-sensitive-value";
        DorisDatasourceConnector connector = new DorisDatasourceConnector(new PgDatasourceConnector("localhost:9030"),
            (i, password) -> { throw new java.sql.SQLException(secret); });
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> connector.test(info, secret));
        assertEquals(502, ex.getStatusCode().value());
        assertFalse(ex.toString().contains(secret));
    }

    @Test void timeoutIsSanitized() {
        DorisDatasourceConnector connector = new DorisDatasourceConnector(new PgDatasourceConnector("localhost:9030"),
            (i, password) -> { throw new java.sql.SQLTimeoutException("synthetic-timeout-sensitive"); });
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> connector.test(info, "synthetic"));
        assertEquals(502, ex.getStatusCode().value());
        assertFalse(ex.toString().contains("synthetic-timeout-sensitive"));
    }

    @Test void interruptedMetadataReadDoesNotReturnPartialResults() throws Exception {
        Connection connection = mock(Connection.class);
        DatabaseMetaData metadata = mock(DatabaseMetaData.class);
        ResultSet tables = mock(ResultSet.class);
        when(connection.getMetaData()).thenReturn(metadata);
        when(metadata.getTables("db", null, null, new String[] {"TABLE"})).thenReturn(tables);
        when(tables.next()).thenReturn(true).thenThrow(new java.sql.SQLNonTransientConnectionException("synthetic-secret"));
        when(tables.getString("TABLE_CAT")).thenReturn("db");
        when(tables.getString("TABLE_TYPE")).thenReturn("TABLE");
        when(tables.getString("TABLE_NAME")).thenReturn("orders");
        DorisDatasourceConnector connector = new DorisDatasourceConnector(new PgDatasourceConnector("localhost:9030"),
            (i, password) -> connection);
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> connector.tables(info, "synthetic", "db"));
        assertEquals(502, ex.getStatusCode().value());
        assertFalse(ex.toString().contains("synthetic-secret"));
        verify(tables).close();
        verify(connection).close();
    }
}
