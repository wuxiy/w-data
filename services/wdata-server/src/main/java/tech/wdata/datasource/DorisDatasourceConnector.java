package tech.wdata.datasource;

import com.mysql.cj.jdbc.MysqlDataSource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.SQLInvalidAuthorizationSpecException;
import java.sql.SQLNonTransientConnectionException;
import java.sql.SQLRecoverableException;
import java.sql.SQLTimeoutException;
import java.sql.SQLTransientConnectionException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;
import tech.wdata.datasource.PgDatasourceConnector.TableInfo;

/** Doris metadata is scoped to the configured catalog; callers enforce project access. */
@Component
public class DorisDatasourceConnector implements DatasourceConnector {
    private static final int MAX_RESULTS = 5000;
    private static final int MAX_SCANNED = 20000;
    private final PgDatasourceConnector policy;
    private final PgDatasourceConnector.ConnectionProvider provider;

    @Autowired
    public DorisDatasourceConnector(PgDatasourceConnector policy) { this(policy, DorisDatasourceConnector::open); }
    DorisDatasourceConnector(PgDatasourceConnector policy, PgDatasourceConnector.ConnectionProvider provider) {
        this.policy = policy;
        this.provider = provider;
    }
    public void test(ConnectionInfo info, String password) {
        with(info, password, c -> {
            try (Statement statement = c.createStatement()) {
                statement.setQueryTimeout(5);
                try (ResultSet rows = statement.executeQuery("SELECT 1")) {
                    if (!rows.next() || rows.getInt(1) != 1) throw new SQLException("Invalid result");
                }
            }
            return null;
        });
    }
    public List<String> schemas(ConnectionInfo info, String password) {
        return with(info, password, c -> {
            List<String> result = new ArrayList<>();
            int scanned = 0;
            try (ResultSet rows = c.getMetaData().getCatalogs()) {
                while (rows.next()) {
                    if (++scanned > MAX_SCANNED) throw tooMany();
                    if (info.database().equals(rows.getString("TABLE_CAT"))) add(result, info.database());
                }
            }
            return List.copyOf(result);
        });
    }
    public List<TableInfo> tables(ConnectionInfo info, String password, String schema) {
        requireNamespace(info, schema);
        return with(info, password, c -> tables(c.getMetaData(), schema, null));
    }
    private List<TableInfo> tables(DatabaseMetaData m, String catalog, String name) throws SQLException {
        List<TableInfo> result = new ArrayList<>();
        int scanned = 0;
        try (ResultSet rows = m.getTables(catalog, null, name == null ? null : pattern(m, name), new String[]{"TABLE"})) {
            while (rows.next()) {
                if (++scanned > MAX_SCANNED) throw tooMany();
                String table = rows.getString("TABLE_NAME");
                if (catalog.equals(rows.getString("TABLE_CAT")) && "TABLE".equals(rows.getString("TABLE_TYPE"))
                    && (name == null || name.equals(table))) {
                    if (table == null) throw new SQLException("Invalid metadata");
                    add(result, new TableInfo(table, "TABLE", rows.getString("REMARKS")));
                }
            }
        }
        result.sort(Comparator.comparing(TableInfo::name));
        return List.copyOf(result);
    }
    public List<ColumnInfo> columns(ConnectionInfo info, String password, String schema, String table) {
        requireNamespace(info, schema);
        if (table == null || table.isBlank() || table.length() > 63 || table.codePoints().anyMatch(Character::isISOControl))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "表名无效");
        return with(info, password, c -> {
            DatabaseMetaData metadata = c.getMetaData();
            if (tables(metadata, schema, table).isEmpty()) return List.of();
            List<ColumnInfo> result = new ArrayList<>();
            int scanned = 0;
            try (ResultSet rows = metadata.getColumns(schema, null, pattern(metadata, table), null)) {
                while (rows.next()) {
                    if (++scanned > MAX_SCANNED) throw tooMany();
                    if (!schema.equals(rows.getString("TABLE_CAT")) || !table.equals(rows.getString("TABLE_NAME"))) continue;
                    String name = rows.getString("COLUMN_NAME");
                    String type = rows.getString("TYPE_NAME");
                    int nullable = rows.getInt("NULLABLE");
                    boolean nullableMissing = rows.wasNull();
                    Integer ordinal = integer(rows, "ORDINAL_POSITION");
                    if (name == null || type == null || ordinal == null || nullableMissing || nullable == DatabaseMetaData.columnNullableUnknown)
                        throw new SQLException("Incomplete metadata");
                    add(result, new ColumnInfo(name, type, integer(rows, "COLUMN_SIZE"), integer(rows, "DECIMAL_DIGITS"),
                        nullable != DatabaseMetaData.columnNoNulls, rows.getString("REMARKS"), null, ordinal,
                        rows.getString("COLUMN_DEF")));
                }
            }
            if (result.isEmpty()) throw new SQLException("Incomplete metadata");
            result.sort(Comparator.comparing(ColumnInfo::ordinal).thenComparing(ColumnInfo::name));
            return List.copyOf(result);
        });
    }
    /** How one CREATE TABLE ended. */
    public enum Outcome {
        /** The database confirmed the statement. */
        DONE,
        /** The database answered with an error, or nothing was ever sent: the table was not created. */
        REFUSED,
        /** The driver reported a timeout or a lost connection after sending: whether the table exists is unknown. */
        UNKNOWN
    }

    /** The outcome with a reason that is safe to show: fixed wording plus the vendor code, never the driver text. */
    public record Execution(Outcome outcome, String reason) {}

    private static final int CREATE_TIMEOUT_SECONDS = 30;

    /**
     * Runs one CREATE TABLE statement. The driver's own messages are dropped: they can carry user names,
     * hosts and SQL text. Only a timeout or a connection loss after the statement was sent leaves the
     * outcome unknown; an error answered by the database means the table was not created.
     */
    public Execution executeCreateTable(ConnectionInfo info, String password, String ddl) {
        try {
            return policy.withWriteConnection(info, password, connection -> {
                try (Statement statement = connection.createStatement()) {
                    statement.setQueryTimeout(CREATE_TIMEOUT_SECONDS);
                    statement.execute(ddl);
                    return new Execution(Outcome.DONE, "建表语句已执行");
                } catch (SQLTimeoutException ex) {
                    return new Execution(Outcome.UNKNOWN, "执行超时，结果待核对");
                } catch (SQLTransientConnectionException | SQLNonTransientConnectionException
                    | SQLRecoverableException ex) {
                    return new Execution(Outcome.UNKNOWN, "连接中断，结果待核对");
                } catch (SQLException ex) {
                    String state = ex.getSQLState() == null ? "" : ex.getSQLState();
                    if (state.startsWith("08")) return new Execution(Outcome.UNKNOWN, "连接中断，结果待核对");
                    return new Execution(Outcome.REFUSED, refused(ex));
                }
            }, provider);
        } catch (PgDatasourceConnector.OpenFailed ex) {
            return new Execution(Outcome.REFUSED, "无法连接数据源，建表语句未执行");
        } catch (SQLException ex) {
            // Unreachable in practice: the operation above reports every SQL error as an Execution.
            return new Execution(Outcome.REFUSED, refused(ex));
        }
    }

    /** The driver text is inspected for its kind only; none of it reaches the caller. */
    private static String refused(SQLException ex) {
        int code = ex.getErrorCode();
        String text = ex.getMessage() == null ? "" : ex.getMessage().toLowerCase(Locale.ROOT);
        boolean denied = ex instanceof SQLInvalidAuthorizationSpecException || code == 1044 || code == 1045
            || code == 1142 || code == 1227 || text.contains("access denied")
            || text.contains("permission denied") || text.contains("privilege");
        if (denied) return "数据源账号没有执行建表的权限";
        if (code == 1050 || code == 1062 || text.contains("already exist")) return "目标表已存在";
        return "数据库拒绝了建表语句（错误代码 " + code + "）";
    }

    private <T> T with(ConnectionInfo info, String password, PgDatasourceConnector.Operation<T> op) {
        return policy.withConnection(info, password, op, provider);
    }

    private static final int SELECT_TIMEOUT_SECONDS = PgDatasourceConnector.SELECT_TIMEOUT_SECONDS;
    /**
     * The engine's own timer is only the backstop for a lost connection, so it sits above the driver's
     * statement timeout: a slow query is always reported by the driver as unknown, never as an engine
     * refusal, whichever timer would have fired first. Still below the socket timeout.
     */
    private static final int SESSION_TIMEOUT_SECONDS = SELECT_TIMEOUT_SECONDS + 5;
    private static final int SELECT_SOCKET_TIMEOUT_SECONDS = 40;

    /**
     * Runs one read-only SELECT. The statement is wrapped as a derived table with a row limit one
     * above the caller's cap, which is how truncation is detected. The wrapped form of a statement
     * starting with WITH works on the real isolated Doris (measured in
     * {@code DorisDatasourceSelectLiveTest}), so every statement is wrapped.
     */
    public SelectExecution executeSelect(ConnectionInfo info, String password, String schema, String statement,
        int maxRows) {
        String wrapped = "SELECT * FROM (" + statement + ") AS wdata_sel LIMIT " + (maxRows + 1);
        try {
            return policy.withQueryConnection(info, password, DorisDatasourceConnector::openQuery, connection -> {
                try (Statement session = connection.createStatement()) {
                    session.execute("SET SESSION query_timeout=" + SESSION_TIMEOUT_SECONDS);
                } catch (SQLException ex) {
                    return classifyFailure(ex);
                }
                try (Statement query = connection.createStatement()) {
                    query.setQueryTimeout(SELECT_TIMEOUT_SECONDS);
                    try (ResultSet rows = query.executeQuery(wrapped)) {
                        return completed(readRows(rows, maxRows));
                    }
                } catch (SQLException ex) {
                    return classifyFailure(ex);
                }
            });
        } catch (PgDatasourceConnector.OpenFailed ex) {
            return SelectExecution.refused("无法连接数据源，查询未执行");
        } catch (SQLException ex) {
            // Unreachable in practice: the operation above reports every SQL error as an execution.
            return classifyFailure(ex);
        }
    }

    private static SelectExecution completed(Selection selection) {
        return new SelectExecution(SelectOutcome.COMPLETED, selection, "查询已完成", null);
    }

    private static SelectExecution classifyFailure(SQLException ex) {
        String state = ex.getSQLState() == null ? "" : ex.getSQLState();
        if (ex instanceof SQLTimeoutException) return SelectExecution.unknown("查询超时，结果未知");
        if (ex instanceof SQLTransientConnectionException || ex instanceof SQLNonTransientConnectionException
            || ex instanceof SQLRecoverableException || state.startsWith("08")) {
            return SelectExecution.unknown("连接中断，结果未知");
        }
        Integer code = ex.getErrorCode() == 0 ? null : ex.getErrorCode();
        return SelectExecution.refused("数据库拒绝了查询" + (code == null ? "" : "（错误代码 " + code + "）"), code);
    }

    /** Reads rows under the caps, mirroring the PostgreSQL connector. */
    private static Selection readRows(ResultSet rows, int maxRows) throws SQLException {
        java.sql.ResultSetMetaData meta = rows.getMetaData();
        int count = meta.getColumnCount();
        List<Selection.SelectionColumn> columns = new ArrayList<>(count);
        for (int i = 1; i <= count; i++) {
            columns.add(new Selection.SelectionColumn(meta.getColumnLabel(i), meta.getColumnTypeName(i)));
        }
        List<List<String>> result = new ArrayList<>();
        long totalBytes = 0;
        boolean truncated = false;
        while (rows.next() && result.size() <= maxRows) {
            if (result.size() == maxRows) {
                truncated = true;
                break;
            }
            List<String> row = new ArrayList<>(count);
            for (int i = 1; i <= count; i++) {
                String value = rows.getString(i);
                if (value != null) {
                    int bytes = value.getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
                    if (bytes > PgDatasourceConnector.MAX_CELL_BYTES) {
                        value = null;
                        truncated = true;
                    } else {
                        totalBytes += bytes;
                    }
                }
                row.add(value);
            }
            result.add(row);
            if (totalBytes > PgDatasourceConnector.MAX_TOTAL_BYTES) {
                truncated = true;
                break;
            }
        }
        return new Selection(List.copyOf(columns), List.copyOf(result), truncated);
    }

    private static Connection openQuery(ConnectionInfo info, String password) throws SQLException {
        MysqlDataSource source = new MysqlDataSource();
        source.setServerName(info.host());
        source.setPortNumber(info.port());
        source.setDatabaseName(info.database());
        source.setDatabaseTerm("CATALOG");
        source.setSslMode(switch (info.sslMode()) { case "disable" -> "DISABLED"; case "require" -> "REQUIRED";
            case "verify-full" -> "VERIFY_IDENTITY"; default -> throw new SQLException("Invalid TLS mode"); });
        source.setConnectTimeout(3000);
        source.setSocketTimeout(SELECT_SOCKET_TIMEOUT_SECONDS * 1000);
        source.setAllowMultiQueries(false);
        source.setAllowLoadLocalInfile(false);
        return source.getConnection(info.username(), password);
    }
    private static Connection open(ConnectionInfo info, String password) throws SQLException {
        MysqlDataSource source = new MysqlDataSource();
        source.setServerName(info.host());
        source.setPortNumber(info.port());
        source.setDatabaseName(info.database());
        source.setDatabaseTerm("CATALOG");
        source.setSslMode(switch (info.sslMode()) { case "disable" -> "DISABLED"; case "require" -> "REQUIRED";
            case "verify-full" -> "VERIFY_IDENTITY"; default -> throw new SQLException("Invalid TLS mode"); });
        source.setConnectTimeout(3000);
        source.setSocketTimeout(5000);
        source.setAllowMultiQueries(false);
        source.setAllowLoadLocalInfile(false);
        return source.getConnection(info.username(), password);
    }
    private static void requireNamespace(ConnectionInfo info, String schema) {
        if (info == null || schema == null || !schema.equals(info.database()))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "数据源不存在或无权访问");
    }
    private static String pattern(DatabaseMetaData metadata, String value) throws SQLException {
        String escape = metadata.getSearchStringEscape();
        if (escape == null || escape.isEmpty()) throw new SQLException("Unsupported metadata escape");
        return value.replace(escape, escape + escape).replace("%", escape + "%").replace("_", escape + "_");
    }
    private static Integer integer(ResultSet rows, String column) throws SQLException {
        int value = rows.getInt(column);
        return rows.wasNull() ? null : value;
    }
    private static <T> void add(List<T> list, T value) {
        if (value == null || list.size() >= MAX_RESULTS) throw tooMany();
        list.add(value);
    }
    private static ResponseStatusException tooMany() {
        return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "数据源元数据过多，无法完整返回");
    }
}
