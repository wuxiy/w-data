package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.mysql.cj.jdbc.MysqlDataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;

/**
 * The read-only query entry against the isolated stack's real Doris: wrapping, the WITH fallback
 * measured here, row and size caps, and refusals that carry neither statement nor credentials.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_E2E_DORIS_PASSWORD", matches = ".+")
class DorisDatasourceSelectLiveTest {

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated Doris environment: " + name);
        return value;
    }

    private ConnectionInfo source() {
        return new ConnectionInfo(required("WDATA_E2E_DORIS_HOST"), Integer.parseInt(required("WDATA_E2E_DORIS_PORT")),
            required("WDATA_E2E_DORIS_DATABASE"), required("WDATA_E2E_DORIS_USERNAME"), "disable");
    }

    private String password() {
        return required("WDATA_E2E_DORIS_PASSWORD");
    }

    private DorisDatasourceConnector connector() {
        return new DorisDatasourceConnector(new PgDatasourceConnector(
            required("WDATA_E2E_DORIS_HOST") + ":" + required("WDATA_E2E_DORIS_PORT")));
    }

    /** Opens the raw channel the measurement and the fixture checks use; production goes through the connector. */
    private Connection raw() throws SQLException {
        MysqlDataSource ds = new MysqlDataSource();
        ds.setServerName(source().host());
        ds.setPortNumber(source().port());
        ds.setDatabaseName(source().database());
        ds.setDatabaseTerm("CATALOG");
        ds.setSslMode("DISABLED");
        ds.setConnectTimeout(3000);
        ds.setSocketTimeout(45000);
        return ds.getConnection(source().username(), password());
    }

    /**
     * The measurement behind the wrapping strategy: the wrapped form of a WITH statement works on
     * real Doris, so the connector wraps every statement (conclusion recorded in
     * docs/design/datasource-management.md).
     */
    @Test
    void aWrappedWithStatementWorksOnRealDoris() throws SQLException {
        try (Connection connection = raw(); Statement statement = connection.createStatement()) {
            statement.setQueryTimeout(30);
            try (ResultSet rows = statement.executeQuery(
                "SELECT * FROM (WITH c AS (SELECT 1 AS one) SELECT one FROM c) AS wdata_sel LIMIT 2")) {
                assertTrue(rows.next());
                assertEquals(1, rows.getInt(1));
            }
        }
    }

    @Test
    void wrappedPlainStatementsAreSortedLimitedAndDetectTruncation() {
        DorisDatasourceConnector connector = connector();
        SelectExecution limited = connector.executeSelect(source(), password(), "",
            "SELECT row_id FROM doris_select_rows ORDER BY row_id LIMIT 5", 1000);
        assertEquals(SelectOutcome.COMPLETED, limited.outcome(), limited.reason());
        assertEquals(5, limited.selection().rows().size());
        assertEquals("0", limited.selection().rows().get(0).get(0));
        assertFalse(limited.selection().truncated());
        SelectExecution capped = connector.executeSelect(source(), password(), "",
            "SELECT row_id FROM doris_select_rows ORDER BY row_id", 1000);
        assertEquals(SelectOutcome.COMPLETED, capped.outcome(), capped.reason());
        assertEquals(1000, capped.selection().rows().size());
        assertTrue(capped.selection().truncated());
    }

    @Test
    void withStatementsRunWrappedLikeEveryOtherStatement() {
        DorisDatasourceConnector connector = connector();
        SelectExecution with = connector.executeSelect(source(), password(), "",
            "WITH c AS (SELECT row_id FROM doris_select_rows ORDER BY row_id LIMIT 3) SELECT row_id FROM c", 2);
        assertEquals(SelectOutcome.COMPLETED, with.outcome(), with.reason());
        assertEquals(2, with.selection().rows().size());
        assertTrue(with.selection().truncated());
    }

    @Test
    void totalBytesAboveTheCapStopTheReadAndFlagTruncation() {
        DorisDatasourceConnector connector = connector();
        SelectExecution big = connector.executeSelect(source(), password(), "",
            "SELECT repeat('a', 10000) AS big FROM doris_select_rows ORDER BY row_id", 1000);
        assertEquals(SelectOutcome.COMPLETED, big.outcome(), big.reason());
        assertTrue(big.selection().rows().size() < 1000, String.valueOf(big.selection().rows().size()));
        assertTrue(big.selection().truncated());
        SelectExecution cell = connector.executeSelect(source(), password(), "",
            "SELECT repeat('a', 60000) AS big", 10);
        assertEquals(SelectOutcome.COMPLETED, cell.outcome(), cell.reason());
        assertTrue(cell.selection().rows().get(0).get(0).length() <= 65535);
    }

    @Test
    void databaseErrorsAreRefusalsWithoutEchoOrCredentials() {
        DorisDatasourceConnector connector = connector();
        SelectExecution missing = connector.executeSelect(source(), password(), "",
            "SELECT * FROM doris_missing_table", 10);
        assertEquals(SelectOutcome.REFUSED, missing.outcome());
        assertTrue(missing.reason().startsWith("数据库拒绝了查询"), missing.reason());
        assertFalse(missing.reason().contains("doris_missing_table"));
        assertFalse(missing.reason().contains(password()));
        // A qualified name outside the registered database is a refusal, not a read.
        SelectExecution elsewhere = connector.executeSelect(source(), password(), "",
            "SELECT doris_id FROM `wi18_modeling`.`doris_orders`", 10);
        assertEquals(SelectOutcome.REFUSED, elsewhere.outcome(), elsewhere.reason());
    }

    @Test
    void anOverlongQueryEndsUnknown() {
        DorisDatasourceConnector connector = connector();
        SelectExecution slow = connector.executeSelect(source(), password(), "", "SELECT sleep(40) AS slept", 10);
        assertEquals(SelectOutcome.UNKNOWN, slow.outcome(), slow.reason());
        assertEquals("查询超时，结果未知", slow.reason());
        assertNull(slow.selection());
    }

    @Test
    void theFixtureReallyHoldsTheRowsTheCapsNeed() throws SQLException {
        try (Connection connection = raw(); Statement statement = connection.createStatement();
             ResultSet rows = statement.executeQuery("SELECT count(*) FROM doris_select_rows")) {
            rows.next();
            assertTrue(rows.getLong(1) >= 1200);
        }
    }
}
