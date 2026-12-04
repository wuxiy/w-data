package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;

/** Runs only against the explicitly provided disposable PostgreSQL source. */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_SOURCE_PASSWORD", matches = ".+")
class PgDatasourceConnectorLiveTest {
    @Test
    void discoversExactTablesAndColumnsWithAReadOnlyAccount() {
        String host = System.getenv("WDATA_TEST_SOURCE_HOST");
        int port = Integer.parseInt(System.getenv("WDATA_TEST_SOURCE_PORT"));
        String password = System.getenv("WDATA_TEST_SOURCE_PASSWORD");
        ConnectionInfo info = new ConnectionInfo(host, port, System.getenv("WDATA_TEST_SOURCE_DATABASE"),
            System.getenv("WDATA_TEST_SOURCE_USER"), "disable");
        PgDatasourceConnector connector = new PgDatasourceConnector(host + ":" + port);
        connector.test(info, password);
        assertTrue(connector.schemas(info, password).contains("fixture"));
        assertEquals(List.of("customer_%"), connector.tables(info, password, "fixture").stream()
            .map(PgDatasourceConnector.TableInfo::name).toList());
        List<ColumnInfo> columns = connector.columns(info, password, "fixture", "customer_%");
        assertEquals(List.of("id", "amount_%", "note"), columns.stream().map(ColumnInfo::name).toList());
        assertTrue(columns.get(0).primaryKey());
        assertEquals(2, columns.get(1).scale());
    }
}
