package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.SQLNonTransientConnectionException;
import java.sql.SQLTimeoutException;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DorisDatasourceConnector.Execution;
import tech.wdata.datasource.DorisDatasourceConnector.Outcome;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;

/**
 * How one CREATE TABLE is classified, with a connection that never leaves the test: only a timeout or a
 * lost connection after sending is unknown; everything the database answers, and a connection that could
 * not even be opened, is a refusal with fixed wording and no driver text.
 */
class DorisCreateTableExecutionTest {
    private static final String DDL = "CREATE TABLE `analytics`.`t` (\n  `id` BIGINT NOT NULL\n) ENGINE=OLAP";
    private final ConnectionInfo info = new ConnectionInfo("127.0.0.1", 9030, "analytics", "writer", "disable");

    @Test
    void aStatementTheDatabaseConfirmsIsDone() throws SQLException {
        assertEquals(new Execution(Outcome.DONE, "建表语句已执行"), run(null));
    }

    @Test
    void aTimeoutOrALostConnectionAfterSendingLeavesTheOutcomeUnknown() throws SQLException {
        assertEquals(Outcome.UNKNOWN, run(new SQLTimeoutException("Statement cancelled due to timeout")).outcome());
        assertEquals(Outcome.UNKNOWN,
            run(new SQLNonTransientConnectionException("Communications link failure", "08S01")).outcome());
    }

    @Test
    void anAnsweredErrorIsARefusalWithoutTheDriverText() throws SQLException {
        Execution denied = run(new SQLException("Access denied for user 'writer'@'10.0.0.9' (using password: YES)",
            "42000", 1045));
        assertEquals(Outcome.REFUSED, denied.outcome());
        assertEquals("数据源账号没有执行建表的权限", denied.reason());
        assertFalse(denied.reason().contains("writer"));

        assertEquals("目标表已存在", run(new SQLException("Table 't' already exists", "42S01", 1050)).reason());
        // Doris reports its own errors under one generic code; the kind is read off the text, never shown.
        assertEquals("数据源账号没有执行建表的权限",
            run(new SQLException("errCode = 2, detailMessage = Access denied for user 'wi18_reader' to 'db'", "HY000", 1105)).reason());
        assertEquals("目标表已存在",
            run(new SQLException("errCode = 2, detailMessage = Table 't' already exists", "HY000", 1105)).reason());
        Execution other = run(new SQLException("syntax error near 'FROM' on host db-internal", "42000", 1064));
        assertEquals("数据库拒绝了建表语句（错误代码 1064）", other.reason());
    }

    @Test
    void aConnectionThatCouldNotBeOpenedMeansNothingWasSent() throws SQLException {
        DorisDatasourceConnector connector = new DorisDatasourceConnector(new PgDatasourceConnector("127.0.0.1:9030"),
            (info, password) -> { throw new SQLException("refused", "08001"); });
        Execution result = connector.executeCreateTable(info, "synthetic", DDL);
        assertEquals(Outcome.REFUSED, result.outcome());
        assertEquals("无法连接数据源，建表语句未执行", result.reason());
    }

    @Test
    void anUnlistedHostIsRefusedBeforeAnyConnectionAndOtherTypesNeverCarryTables() {
        DorisDatasourceConnector unlisted = new DorisDatasourceConnector(new PgDatasourceConnector("10.9.9.9:9030"));
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> unlisted.executeCreateTable(info, "synthetic", DDL));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatusCode());

        PgDatasourceConnector pg = new PgDatasourceConnector("127.0.0.1:9030");
        ResponseStatusException unsupported = assertThrows(ResponseStatusException.class,
            () -> pg.executeCreateTable(info, "synthetic", DDL));
        assertEquals(HttpStatus.BAD_REQUEST, unsupported.getStatusCode());
    }

    private Execution run(SQLException failure) throws SQLException {
        Connection connection = mock(Connection.class);
        java.sql.Statement statement = mock(java.sql.Statement.class);
        when(connection.createStatement()).thenReturn(statement);
        when(statement.execute(anyString())).thenAnswer(call -> {
            if (failure != null) throw failure;
            return false;
        });
        DorisDatasourceConnector connector = new DorisDatasourceConnector(new PgDatasourceConnector("127.0.0.1:9030"),
            (info, password) -> connection);
        return connector.executeCreateTable(info, "synthetic", DDL);
    }
}
