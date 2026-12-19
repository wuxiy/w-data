package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.postgresql.ds.PGSimpleDataSource;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The read-only query entry against the isolated stack's real PostgreSQL: rows, caps, result
 * classification and the authorization parity with discovery; then the statement rules on the text
 * this database reads differently from a scan that knows no escapes. Every account comes from the
 * runner through the environment; the fixture rows are the runner's synthetic ones.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_SOURCE_PASSWORD", matches = ".+")
class PgDatasourceSelectLiveTest {
    private ConnectionInfo source;
    private String sourcePassword;
    private PgDatasourceConnector connector;

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated environment: " + name);
        return value;
    }

    private PgDatasourceConnector connector() {
        if (connector == null) {
            source();
            connector = new PgDatasourceConnector(source.host() + ":" + source.port());
        }
        return connector;
    }

    /**
     * Statements that hide a second statement from a scan which does not read escapes, quoting and
     * comments the way the database does; the fixture's table is the hidden statement's target.
     */
    private static List<String> hiddenStatements(String table) {
        return List.of(
            "SELECT 'a\\'b'); DROP TABLE " + table + "; --",              // a backslash before the quote
            "SELECT E'a\\'b'); DROP TABLE " + table + "; --",             // the escape-string prefix
            "SELECT $$a'$$; DROP TABLE " + table + "; --'",               // dollar quotes
            "SELECT $tag$a'$tag$; DROP TABLE " + table + "; --'",
            "SELECT `a'`; DROP TABLE " + table + "; --'",                 // a quote inside a backtick identifier
            "SELECT 1 AS x) AS wdata_sel -- c\r; DROP TABLE " + table + "; --'",  // a carriage return ends the comment
            "SELECT 1 AS x) AS wdata_sel # don't\n; DROP TABLE " + table + "; --'", // a hash mark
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

    private static final List<String> HIDDEN_FRAGMENTS = List.of(
        "name = 'x\\'y' OR 1=1",
        "name = $$x$$",
        "name = `a'`; DROP TABLE x; --'",
        "a = 1 --x'a\n) OR 1=1; DROP TABLE x; --'",
        "a = 1 --x'a\n) OR sleep(5) > 0; --'",
        "a = 1 --x'a\n) OR 1=1 UNION SELECT 1; --'",
        "a = 1 /* /* */ 'a */ ) OR 1=1; DROP TABLE x; --'",
        "a # b",
        "a = 'x",
        "a /*! OR 1=1 */");

    @Test
    void returnsRowsWithTheirColumnsAndAppliesTheRowCap() {
        ConnectionInfo info = source();
        PgDatasourceConnector connector = connector();
        SelectExecution plain = connector.executeSelect(info, password(), "fixture",
            "SELECT id, note FROM \"customer_%\" ORDER BY id", 1000);
        assertEquals(SelectOutcome.COMPLETED, plain.outcome(), plain.reason());
        Selection selection = plain.selection();
        assertEquals(List.of("id", "note"), selection.columns().stream().map(Selection.SelectionColumn::name).toList());
        assertEquals(3, selection.rows().size());
        assertEquals(List.of("1", "alpha"), selection.rows().get(0));
        assertFalse(selection.truncated());
        SelectExecution capped = connector.executeSelect(info, password(), "fixture",
            "SELECT n FROM generate_series(1, 30) AS g(n)", 10);
        assertEquals(SelectOutcome.COMPLETED, capped.outcome(), capped.reason());
        assertEquals(10, capped.selection().rows().size());
        assertTrue(capped.selection().truncated());
        SelectExecution withinCap = connector.executeSelect(info, password(), "fixture",
            "SELECT n FROM generate_series(1, 30) AS g(n)", 1000);
        assertEquals(30, withinCap.selection().rows().size());
        assertFalse(withinCap.selection().truncated());
    }

    @Test
    void wrapsWithQueriesAndKeepsTheSessionOnTheRegisteredSchema() {
        PgDatasourceConnector connector = connector();
        SelectExecution with = connector.executeSelect(source(), password(), "fixture",
            "WITH c AS (SELECT 1 AS one, 'a' AS tag) SELECT one, tag FROM c", 10);
        assertEquals(SelectOutcome.COMPLETED, with.outcome(), with.reason());
        assertEquals(List.of("1", "a"), with.selection().rows().get(0));
        // The unqualified table name resolves through the registered schema's search path.
        SelectExecution unqualified = connector.executeSelect(source(), password(), "fixture",
            "SELECT count(*) AS n FROM \"customer_%\"", 10);
        assertEquals("3", unqualified.selection().rows().get(0).get(0));
    }

    @Test
    void oversizedCellsAndTotalsAreNulledOrCutAndFlagged() {
        PgDatasourceConnector connector = connector();
        SelectExecution cell = connector.executeSelect(source(), password(), "fixture",
            "SELECT repeat('a', 1100000) AS big", 10);
        assertEquals(SelectOutcome.COMPLETED, cell.outcome(), cell.reason());
        assertNull(cell.selection().rows().get(0).get(0));
        assertTrue(cell.selection().truncated());
        SelectExecution total = connector.executeSelect(source(), password(), "fixture",
            "SELECT repeat('a', 900000) AS big FROM generate_series(1, 10)", 1000);
        assertEquals(SelectOutcome.COMPLETED, total.outcome(), total.reason());
        assertTrue(total.selection().rows().size() < 10, String.valueOf(total.selection().rows().size()));
        assertTrue(total.selection().truncated());
        // The cells of the stopped read stay under the per-cell cap, so none of them was nulled.
        assertTrue(total.selection().rows().stream().allMatch(row -> row.get(0) != null));
    }

    @Test
    void anOverlongQueryEndsUnknownWithoutEchoingAnything() {
        SelectExecution slow = connector().executeSelect(source(), password(), "fixture",
            "SELECT pg_sleep(40) AS slept", 10);
        assertEquals(SelectOutcome.UNKNOWN, slow.outcome(), slow.reason());
        assertEquals("查询超时，结果未知", slow.reason());
        assertNull(slow.selection());
        assertFalse(slow.reason().contains("pg_sleep"));
    }

    @Test
    void databaseErrorsAreRefusalsWithoutStatementEchoOrCredentials() {
        PgDatasourceConnector connector = connector();
        SelectExecution missing = connector.executeSelect(source(), password(), "fixture",
            "SELECT definitely_missing_column FROM \"customer_%\"", 10);
        assertEquals(SelectOutcome.REFUSED, missing.outcome());
        assertTrue(missing.reason().startsWith("数据库拒绝了查询"), missing.reason());
        assertFalse(missing.reason().contains("definitely_missing"));
        assertFalse(missing.reason().contains(password()));
        SelectExecution broken = connector.executeSelect(source(), password(), "fixture",
            "SELECT FROM WHERE", 10);
        assertEquals(SelectOutcome.REFUSED, broken.outcome());
        assertTrue(broken.reason().startsWith("数据库拒绝了查询"), broken.reason());
    }

    @Test
    void theServiceEnforcesDiscoveryAuthorizationAndTheStatementRules() {
        try (SelectServiceFixture fx = SelectServiceFixture.open()) {
            Principal owner = fx.principal(11);
            SelectExecution ok = fx.datasources.select(owner, fx.project, fx.pgDatasource,
                "SELECT id FROM \"customer_%\" ORDER BY id", 10);
            assertEquals(SelectOutcome.COMPLETED, ok.outcome(), ok.reason());
            assertEquals(3, ok.selection().rows().size());
            // The statement rules run inside the domain, before any connection is opened.
            for (String statement : List.of("SELECT 1; DROP TABLE t", "DELETE FROM t", "SELECT 1 INTO out_table",
                "WITH w AS (INSERT INTO t VALUES (1)) SELECT * FROM w", "SET search_path TO public", "")) {
                assertEquals(400,
                    status(() -> fx.datasources.select(owner, fx.project, fx.pgDatasource, statement, 10)), statement);
            }
            assertEquals(400, status(() -> fx.datasources.select(owner, fx.project, fx.pgDatasource, "SELECT 1", 0)));
            assertEquals(400, status(() -> fx.datasources.select(owner, fx.project, fx.pgDatasource, "SELECT 1", 1001)));
            // Same authorization verdicts as the discovery endpoints: a member without the project
            // permission is 403, a non-member 404, everything else out of reach 404.
            assertEquals(403,
                status(() -> fx.datasources.select(fx.principal(22), fx.project, fx.pgDatasource, "SELECT 1", 10)));
            assertEquals(404, status(
                () -> fx.datasources.select(fx.principal(33, false), fx.project, fx.pgDatasource, "SELECT 1", 10)));
            assertEquals(404,
                status(() -> fx.datasources.select(owner, fx.project + 1, fx.pgDatasource, "SELECT 1", 10)));
            assertEquals(400, status(() -> fx.datasources.requireFilterFragment("a UNION SELECT 1")));
            fx.datasources.requireFilterFragment("amount > 10");
        }
    }

    @Test
    void hiddenSecondStatementsAreRefusedBeforeTheDatabaseAndTheFixtureStaysIntact() {
        try (SelectServiceFixture fx = SelectServiceFixture.open()) {
            Principal owner = fx.principal(11);
            long datasource = fx.pgDatasource;
            String fixtureRows = "SELECT count(*) AS n FROM \"customer_%\"";
            assertEquals(List.of("3"), fixtureCount(fx, owner, fixtureRows));
            // Cut off from the database, the datasource can only answer through the rules: a 400 here
            // is the rules, before a connection is even attempted.
            fx.cutOff(datasource);
            for (String payload : hiddenStatements("\"customer_%\"")) {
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
            fx.reconnect(datasource, source().port());
            for (String fragment : HIDDEN_FRAGMENTS) {
                ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                    () -> fx.datasources.requireFilterFragment(fragment), fragment);
                assertEquals(400, ex.getStatusCode().value(), fragment);
                assertEquals("过滤条件无效", ex.getReason(), fragment);
            }
            // A closed backtick identifier with a quote inside is a plain identifier.
            fx.datasources.requireFilterFragment("name = `a'` OR 1=1");
            // The same payloads against the reachable source, and the fixture is as it was.
            for (String payload : hiddenStatements("\"customer_%\"")) {
                assertEquals(400,
                    status(() -> fx.datasources.select(owner, fx.project, datasource, payload, 10)), payload);
            }
            assertEquals(List.of("3"), fixtureCount(fx, owner, fixtureRows));
        }
    }

    private static List<String> fixtureCount(SelectServiceFixture fx, Principal owner, String statement) {
        SelectExecution execution = fx.datasources.select(owner, fx.project, fx.pgDatasource, statement, 1);
        assertEquals(SelectOutcome.COMPLETED, execution.outcome(), execution.reason());
        return execution.selection().rows().get(0);
    }

    /** What this PostgreSQL does with the text: each line is a reading a scan without escapes gets wrong. */
    @Test
    void postgresqlReadsTheTextDifferentlyFromAScanThatKnowsNoEscapes() throws SQLException {
        try (Connection connection = raw()) {
            assertEquals("1", scalar(connection, "SELECT 1--1"));                 // two dashes are always a comment
            assertEquals("a'", scalar(connection, "SELECT $$a'$$"));              // a quote inside dollar quotes is no delimiter
            assertEquals("a'b", scalar(connection, "SELECT E'a\\'b'"));           // a backslash extends an E string
            assertEquals("3", scalar(connection, "SELECT 1 # 2"));               // the hash mark is an operator
            assertEquals("1|2", scalar(connection, "SELECT 1 -- x\r, 2"));        // a carriage return ends the comment
            assertEquals("1", scalar(connection, "SELECT 1 -- x\u2028, 2"));      // a Unicode line separator does not
            assertEquals("1", scalar(connection, "SELECT 1 /* /* a */ , 2 */")); // block comments nest
            // In a standard string the backslash is an ordinary character: the second quote is never closed.
            assertThrows(SQLException.class, () -> scalar(connection, "SELECT 'a\\'b'"));
        }
    }

    /**
     * The line of defence behind the rules, measured without them: on a read-write connection the
     * engine runs the hidden statement of every payload shape; with the connector's transaction
     * settings the server refuses it.
     */
    @Test
    void theHiddenStatementsRunOnAReadWriteConnectionAndTheReadOnlyTransactionRefusesThem() throws SQLException {
        List<String> payloads = List.of(
            "SELECT $$a'$$ AS x) AS wdata_sel; DROP TABLE fixture.\"%s\"; --'",       // a quote inside dollar quotes
            "SELECT 1 --x'a\n) w; DROP TABLE fixture.\"%s\"; --'",                    // a quote inside a line comment
            "SELECT 1 /* /* */ 'a */ ) w; DROP TABLE fixture.\"%s\"; --'");          // inside a nested block comment
        for (String template : payloads) {
            String table = "select_hidden_" + Long.toHexString(ThreadLocalRandom.current().nextLong());
            String wrapped = "SELECT * FROM (" + String.format(template, table) + ") AS wdata_sel LIMIT 11";
            String exists = "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'fixture' "
                + "AND table_name = '" + table + "'";
            createThrowaway(table);
            try (Connection writer = raw()) {
                writer.setAutoCommit(false);
                executeAll(writer, wrapped);
                writer.commit();
                // The first statement is a query, the hidden one dropped the table.
                assertEquals("0", scalar(writer, exists), wrapped);
            }
            createThrowaway(table);
            try (Connection reader = raw()) {
                reader.setAutoCommit(false);
                reader.setReadOnly(true);
                SQLException ex = assertThrows(SQLException.class, () -> executeAll(reader, wrapped));
                assertEquals("25006", ex.getSQLState(), String.valueOf(ex.getMessage()));
                reader.rollback();
            }
            try (Connection writer = raw()) {
                writer.setAutoCommit(false);
                assertEquals("1", scalar(writer, exists), wrapped);
                writer.createStatement().execute("DROP TABLE fixture.\"" + table + "\"");
                writer.commit();
            }
        }
    }

    private void createThrowaway(String table) throws SQLException {
        try (Connection writer = raw()) {
            writer.setAutoCommit(false);
            writer.createStatement().execute("CREATE TABLE fixture.\"" + table + "\" (id int PRIMARY KEY)");
            writer.commit();
        }
    }

    /**
     * The one place the two engines still read differently: Doris quotes an identifier with
     * backticks, PostgreSQL reads a backtick as an operator character no operator uses. A payload the
     * scan ignores as one backtick identifier fails on PostgreSQL before anything runs.
     */
    @Test
    void aBacktickPayloadTheScanIgnoresFailsOnPostgresqlBeforeAnythingRuns() throws SQLException {
        String table = "select_hidden_" + Long.toHexString(ThreadLocalRandom.current().nextLong());
        String statement = "SELECT 1 `a; DROP TABLE fixture.\"" + table + "\"; --` AS x";
        // The scan reads the backtick pair as one identifier: the hidden statement is inside it.
        assertEquals("SELECT 1   AS x", SelectRules.scan(statement));
        createThrowaway(table);
        String wrapped = "SELECT * FROM (" + statement + ") AS wdata_sel LIMIT 11";
        try (Connection writer = raw()) {
            writer.setAutoCommit(false);
            SQLException ex = assertThrows(SQLException.class, () -> executeAll(writer, wrapped));
            assertEquals("42601", ex.getSQLState(), String.valueOf(ex.getMessage()));
            writer.rollback();
            assertEquals("1", scalar(writer, "SELECT count(*) FROM information_schema.tables "
                + "WHERE table_schema = 'fixture' AND table_name = '" + table + "'"));
            writer.createStatement().execute("DROP TABLE fixture.\"" + table + "\"");
            writer.commit();
        }
    }

    /** Runs every statement of a multi-statement text, as the driver would when no rule stood in the way. */
    private static void executeAll(Connection connection, String sql) throws SQLException {
        try (Statement statement = connection.createStatement()) {
            boolean result = statement.execute(sql);
            while (result || statement.getUpdateCount() != -1) {
                result = statement.getMoreResults(Statement.CLOSE_CURRENT_RESULT);
            }
        }
    }

    private Connection raw() throws SQLException {
        ConnectionInfo info = source();
        PGSimpleDataSource ds = new PGSimpleDataSource();
        ds.setServerNames(new String[] {info.host()});
        ds.setPortNumbers(new int[] {info.port()});
        ds.setDatabaseName(info.database());
        ds.setUser(info.username());
        ds.setPassword(password());
        ds.setSslMode("disable");
        ds.setConnectTimeout(5);
        ds.setSocketTimeout(30);
        ds.setCurrentSchema("fixture");
        return ds.getConnection();
    }

    /** The single row of a query, its columns joined; a second row fails the test. */
    private static String scalar(Connection connection, String sql) throws SQLException {
        try (Statement statement = connection.createStatement(); ResultSet rows = statement.executeQuery(sql)) {
            assertTrue(rows.next(), sql);
            List<String> values = new ArrayList<>();
            for (int i = 1; i <= rows.getMetaData().getColumnCount(); i++) values.add(rows.getString(i));
            assertFalse(rows.next(), sql);
            return String.join("|", values);
        }
    }

    private ConnectionInfo source() {
        if (source == null) {
            source = new ConnectionInfo(required("WDATA_TEST_SOURCE_HOST"),
                Integer.parseInt(required("WDATA_TEST_SOURCE_PORT")), required("WDATA_TEST_SOURCE_DATABASE"),
                required("WDATA_TEST_SOURCE_USER"), "disable");
        }
        return source;
    }

    private String password() {
        if (sourcePassword == null) sourcePassword = required("WDATA_TEST_SOURCE_PASSWORD");
        return sourcePassword;
    }

    private interface Action {
        void run();
    }

    private static int status(Action action) {
        try {
            action.run();
            return 200;
        } catch (org.springframework.web.server.ResponseStatusException ex) {
            return ex.getStatusCode().value();
        }
    }
}
