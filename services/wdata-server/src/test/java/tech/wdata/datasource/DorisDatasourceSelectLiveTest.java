package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.mysql.cj.jdbc.MysqlDataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The read-only query entry against the isolated stack's real Doris: wrapping, the WITH fallback
 * measured here, row and size caps, refusals that carry neither statement nor credentials, and the
 * statement rules on the text this engine reads differently from a scan that knows no escapes.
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
        return doris(false, "WDATA_E2E_DORIS_", 45000);
    }

    /** A raw channel on the runner's Doris: the reader by default, the writer for the prefix of its variables. */
    private Connection doris(boolean multiQueries, String prefix, int socketTimeout) throws SQLException {
        MysqlDataSource ds = new MysqlDataSource();
        ds.setServerName(required(prefix + "HOST"));
        ds.setPortNumber(Integer.parseInt(required(prefix + "PORT")));
        ds.setDatabaseName(required(prefix + "DATABASE"));
        ds.setDatabaseTerm("CATALOG");
        ds.setSslMode("DISABLED");
        ds.setConnectTimeout(3000);
        ds.setSocketTimeout(socketTimeout);
        ds.setAllowMultiQueries(multiQueries);
        return ds.getConnection(required(prefix + "USERNAME"), required(prefix + "PASSWORD"));
    }

    private static String scalar(Connection connection, String sql) throws SQLException {
        try (Statement statement = connection.createStatement(); ResultSet rows = statement.executeQuery(sql)) {
            assertTrue(rows.next(), sql);
            return rows.getString(1);
        }
    }

    private List<String> row(String statement) {
        SelectExecution execution = connector().executeSelect(source(), password(), "", statement, 10);
        assertEquals(SelectOutcome.COMPLETED, execution.outcome(), execution.reason());
        return execution.selection().rows().get(0);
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

    /**
     * Statements that hide a second statement from a scan which does not read escapes, quoting and
     * comments the way the engine does; the fixture's table is the hidden statement's target.
     */
    private static List<String> hiddenStatements(String table) {
        return List.of(
            "SELECT 'a\\'b'); DROP TABLE " + table + "; --",              // a backslash before the quote
            "SELECT 1 AS `a'`) AS wdata_sel; DROP TABLE " + table + "; --'",   // a quote inside a backtick identifier
            "SELECT 1 AS x) AS wdata_sel -- c\r; DROP TABLE " + table + "; --'",  // a carriage return ends the comment
            "SELECT 1 AS x) AS wdata_sel # don't\n; DROP TABLE " + table + "; --'", // a hash mark
            "SELECT $$a'$$; DROP TABLE " + table + "; --'",               // dollar quotes, refused the same way
            "SELECT 1 /*! ; DROP TABLE " + table + "; */ */",            // an executable comment
            // Round 2: a quote inside what the engine reads as a comment, closing the wrapper after the comment ends.
            "SELECT 1 --x'a\n) w; DROP TABLE " + table + "; --'",
            "SELECT 1 --'a\n) w; DROP TABLE " + table + "; --'",
            "SELECT 1 ---'a\n) w; DROP TABLE " + table + "; --'",
            "SELECT 1 --1'a\n) w; DROP TABLE " + table + "; --'",
            "SELECT 1 --x'a\r\n) w; DROP TABLE " + table + "; --'",
            "SELECT 1 /* /* */ 'a */ ) w; DROP TABLE " + table + "; --'",
            "SELECT 'a", "SELECT \"a", "SELECT `a", "SELECT 1 /* a");     // never closed
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
    void hiddenSecondStatementsAreRefusedBeforeTheDatabaseAndTheFixtureStaysIntact() {
        try (SelectServiceFixture fx = SelectServiceFixture.open()) {
            Principal owner = fx.principal(11);
            int port = Integer.parseInt(required("WDATA_E2E_DORIS_PORT"));
            long datasource = fx.doris("查询源-12", port);
            String fixtureRows = "SELECT count(*) AS n FROM doris_select_rows";
            assertEquals(List.of("1200"), fixtureCount(fx, owner, datasource, fixtureRows));
            // Cut off from the engine, the datasource can only answer through the rules: a 400 here
            // is the rules, before a connection is even attempted.
            fx.cutOff(datasource);
            for (String payload : hiddenStatements("doris_select_rows")) {
                ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                    () -> fx.datasources.select(owner, fx.project, datasource, payload, 10), payload);
                assertEquals(400, ex.getStatusCode().value(), payload);
                assertEquals("只接受一条只读查询语句", ex.getReason(), payload);
            }
            // The control: a statement the rules accept does reach the connector, which answers with
            // its own refusal instead of a 400.
            SelectExecution control = fx.datasources.select(owner, fx.project, datasource, "SELECT 1", 10);
            assertEquals(SelectOutcome.REFUSED, control.outcome(), control.reason());
            assertEquals("无法连接数据源，查询未执行", control.reason());
            fx.reconnect(datasource, port);
            for (String fragment : List.of("name = 'x\\'y' OR 1=1", "name = `a'`; DROP TABLE x; --'", "a # b",
                "a = 1 --x'a\n) OR 1=1; DROP TABLE x; --'", "a = 1 --x'a\n) OR sleep(5) > 0; --'",
                "a = 1 --x'a\n) OR 1=1 UNION SELECT 1; --'", "a = 1 /* /* */ 'a */ ) OR 1=1; DROP TABLE x; --'")) {
                ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                    () -> fx.datasources.requireFilterFragment(fragment), fragment);
                assertEquals(400, ex.getStatusCode().value(), fragment);
                assertEquals("过滤条件无效", ex.getReason(), fragment);
            }
            // A closed backtick identifier with a quote inside is a plain identifier.
            fx.datasources.requireFilterFragment("name = `a'` OR 1=1");
            // The same payloads against the reachable source, and the fixture is as it was.
            for (String payload : hiddenStatements("doris_select_rows")) {
                ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                    () -> fx.datasources.select(owner, fx.project, datasource, payload, 10), payload);
                assertEquals(400, ex.getStatusCode().value(), payload);
            }
            assertEquals(List.of("1200"), fixtureCount(fx, owner, datasource, fixtureRows));
        }
    }

    private static List<String> fixtureCount(SelectServiceFixture fx, Principal owner, long datasource,
        String statement) {
        SelectExecution execution = fx.datasources.select(owner, fx.project, datasource, statement, 1);
        assertEquals(SelectOutcome.COMPLETED, execution.outcome(), execution.reason());
        return execution.selection().rows().get(0);
    }

    /** What this Doris does with the text: each line is a reading a scan without escapes could get wrong. */
    @Test
    void dorisReadsTheTextDifferentlyFromAScanThatKnowsNoEscapes() throws SQLException {
        assertEquals(List.of("a'b"), row("SELECT 'a\\'b' AS x"));               // a backslash extends the literal
        assertEquals(List.of("1"), row("SELECT 1 AS `a'b`"));                  // a quote inside backticks is no delimiter
        assertEquals(List.of("1", "2", "3"), row("SELECT 1 AS a, 2 AS b -- x\r, 3 AS c")); // a carriage return ends the comment
        assertEquals(List.of("1"), row("SELECT 1 /* /* a */ , 2 */"));         // block comments nest
        // The hash mark is neither a comment nor an operator here: the engine refuses the statement.
        assertEquals(SelectOutcome.REFUSED,
            connector().executeSelect(source(), password(), "", "SELECT 1 # c\n", 10).outcome());
        // Two dashes are a comment even without whitespace after them on this engine (MySQL reads a double minus).
        // A Unicode line separator does not end the comment on this engine either.
        assertEquals(2, columns("SELECT 1 AS a, 2 AS b -- x\u2028, 3 AS c"));
        try (Connection connection = raw()) {
            assertEquals("1", scalar(connection, "SELECT 1--1"));
            assertEquals("1", scalar(connection, "SELECT 1 --x"));
        }
    }

    /** The column count of a single statement run without the connector's wrapper. */
    private int columns(String sql) throws SQLException {
        try (Connection connection = raw(); Statement statement = connection.createStatement();
             ResultSet rows = statement.executeQuery(sql)) {
            return rows.getMetaData().getColumnCount();
        }
    }

    /**
     * Why the rules, not the driver, are the defence on Doris: with the connector's own driver
     * settings (multi-queries off) a hidden second statement still runs once the text reaches the
     * engine, whatever hid it from a scan. The table is the test's own, in the database where the
     * runner's writer account may create tables.
     */
    @Test
    @EnabledIfEnvironmentVariable(named = "WDATA_E2E_DORIS_WRITER_PASSWORD", matches = ".+")
    void withoutTheRulesAHiddenStatementRunsEvenWithTheDriversMultiQueriesOff() throws SQLException {
        List<String> statements = List.of(
            "SELECT 'a\\'b' AS x) AS wdata_sel; DROP TABLE wi18_modeling.%s; --'",   // a backslash extends the literal
            "SELECT 1 --x'a\n) w; DROP TABLE wi18_modeling.%s; --'",                 // a quote inside a line comment
            "SELECT 1 /* /* */ 'a */ ) w; DROP TABLE wi18_modeling.%s; --'");        // inside a nested block comment
        try {
            for (String template : statements) {
                String table = "select_hidden_" + Long.toHexString(ThreadLocalRandom.current().nextLong());
                String full = "wi18_modeling." + table;
                String exists = "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'wi18_modeling' "
                    + "AND table_name = '" + table + "'";
                try (Connection writer = doris(false, "WDATA_E2E_DORIS_WRITER_", 45000);
                     Statement statement = writer.createStatement()) {
                    statement.execute("CREATE TABLE " + full + " (id INT NOT NULL) DUPLICATE KEY(id) "
                        + "DISTRIBUTED BY HASH(id) BUCKETS 1 PROPERTIES (\"replication_num\"=\"1\")");
                }
                try (Connection payload = doris(false, "WDATA_E2E_DORIS_WRITER_", 3000);
                     Statement statement = payload.createStatement()) {
                    try {
                        statement.execute("SELECT * FROM (" + String.format(template, table) + ") AS wdata_sel LIMIT 11");
                    } catch (SQLException ex) {
                        // The driver may wait for a result the engine never sends and time out: the statement has run by then.
                    }
                }
                try (Connection observer = doris(false, "WDATA_E2E_DORIS_WRITER_", 45000)) {
                    String left = "1";
                    for (int i = 0; i < 40 && !"0".equals(left); i++) {
                        left = scalar(observer, exists);
                        if (!"0".equals(left)) Thread.sleep(500);
                    }
                    assertEquals("0", left, "the hidden DROP TABLE ran although the driver had multi-queries off: "
                        + template);
                }
                try (Connection cleanup = doris(false, "WDATA_E2E_DORIS_WRITER_", 45000);
                     Statement statement = cleanup.createStatement()) {
                    statement.execute("DROP TABLE IF EXISTS " + full);
                }
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(ex);
        }
    }
}
