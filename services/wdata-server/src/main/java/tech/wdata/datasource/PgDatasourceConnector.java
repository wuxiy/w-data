package tech.wdata.datasource;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.Semaphore;
import org.postgresql.ds.PGSimpleDataSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Bounded PostgreSQL connection and metadata operations; callers own authorization. */
@Component
public class PgDatasourceConnector implements DatasourceConnector {
    private static final int MAX_RESULTS = 5000;
    private static final int MAX_SCANNED = 20000;
    private static final Set<String> SSL_MODES = Set.of("disable", "require", "verify-full");
    private final Set<Endpoint> allowed;
    private final Semaphore permits = new Semaphore(8, true);
    private final ConnectionProvider provider;

    public record ConnectionInfo(String host, int port, String database, String username, String sslMode) {}
    public record TableInfo(String name, String type, String remarks) {}
    public record ColumnInfo(String name, String type, Integer size, Integer scale, boolean nullable,
        String remarks, Boolean primaryKey, Integer ordinal, String defaultValue) {}
    private record Endpoint(String host, int port) {}

    @FunctionalInterface
    interface ConnectionProvider { Connection open(ConnectionInfo info, String password) throws SQLException; }
    @FunctionalInterface
    interface Operation<T> { T apply(Connection connection) throws SQLException; }
    private static class TooManyResults extends RuntimeException {}

    @Autowired
    public PgDatasourceConnector(@Value("${wdata.datasource.allowed-hosts:}") String allowedHosts) {
        this(allowedHosts, PgDatasourceConnector::open);
    }

    PgDatasourceConnector(String allowedHosts, ConnectionProvider provider) {
        this.allowed = parseAllowedHosts(allowedHosts);
        this.provider = provider;
    }

    public void test(ConnectionInfo info, String password) {
        withConnection(info, password, connection -> {
            try (Statement statement = connection.createStatement()) {
                statement.setQueryTimeout(5);
                try (ResultSet result = statement.executeQuery("SELECT 1")) {
                    if (!result.next() || result.getInt(1) != 1) throw new SQLException("Invalid result");
                }
            }
            return null;
        });
    }

    public List<String> schemas(ConnectionInfo info, String password) {
        return withConnection(info, password, connection -> {
            List<String> results = new ArrayList<>();
            try (ResultSet rows = connection.getMetaData().getSchemas()) {
                while (rows.next()) add(results, rows.getString("TABLE_SCHEM"));
            }
            results.sort(Comparator.naturalOrder());
            return List.copyOf(results);
        });
    }

    public List<TableInfo> tables(ConnectionInfo info, String password, String schema) {
        requireIdentifier(schema);
        return withConnection(info, password, connection -> {
            DatabaseMetaData metadata = connection.getMetaData();
            String pattern = pattern(metadata, schema);
            List<TableInfo> results = new ArrayList<>();
            try (ResultSet rows = metadata.getTables(null, pattern, null, new String[] {"TABLE"})) {
                int scanned = 0;
                while (rows.next()) {
                    if (++scanned > MAX_SCANNED) throw tooManyResults();
                    if (schema.equals(rows.getString("TABLE_SCHEM")) && "TABLE".equals(rows.getString("TABLE_TYPE"))) {
                        String name = rows.getString("TABLE_NAME");
                        if (name == null) throw new SQLException("Invalid metadata");
                        add(results, new TableInfo(name, "TABLE", rows.getString("REMARKS")));
                    }
                }
            }
            results.sort(Comparator.comparing(TableInfo::name));
            return List.copyOf(results);
        });
    }

    public List<ColumnInfo> columns(ConnectionInfo info, String password, String schema, String table) {
        requireIdentifier(schema);
        requireIdentifier(table);
        return withConnection(info, password, connection -> {
            DatabaseMetaData metadata = connection.getMetaData();
            Set<String> primaryKeys = new HashSet<>();
            try (ResultSet rows = metadata.getPrimaryKeys(null, schema, table)) {
                int scanned = 0;
                while (rows.next()) {
                    if (++scanned > MAX_SCANNED) throw tooManyResults();
                    if (schema.equals(rows.getString("TABLE_SCHEM"))
                        && table.equals(rows.getString("TABLE_NAME"))) {
                        if (primaryKeys.size() >= MAX_RESULTS) throw tooManyResults();
                        primaryKeys.add(rows.getString("COLUMN_NAME"));
                    }
                }
            }
            List<ColumnInfo> results = new ArrayList<>();
            try (ResultSet rows = metadata.getColumns(null, pattern(metadata, schema), pattern(metadata, table), null)) {
                int scanned = 0;
                while (rows.next()) {
                    if (++scanned > MAX_SCANNED) throw tooManyResults();
                    if (!schema.equals(rows.getString("TABLE_SCHEM"))
                        || !table.equals(rows.getString("TABLE_NAME"))) continue;
                    String name = rows.getString("COLUMN_NAME");
                    if (name == null) throw new SQLException("Invalid metadata");
                    String type = rows.getString("TYPE_NAME");
                    Integer size = integer(rows, "COLUMN_SIZE");
                    Integer scale = integer(rows, "DECIMAL_DIGITS");
                    boolean nullable = rows.getInt("NULLABLE") != DatabaseMetaData.columnNoNulls;
                    String remarks = rows.getString("REMARKS");
                    Integer ordinal = integer(rows, "ORDINAL_POSITION");
                    String defaultValue = rows.getString("COLUMN_DEF");
                    add(results, new ColumnInfo(name, type, size, scale, nullable, remarks,
                        primaryKeys.contains(name), ordinal, defaultValue));
                }
            }
            results.sort(Comparator.comparing(ColumnInfo::ordinal, Comparator.nullsLast(Integer::compareTo))
                .thenComparing(ColumnInfo::name));
            return List.copyOf(results);
        });
    }

    private <T> T withConnection(ConnectionInfo info, String password, Operation<T> operation) {
        return withConnection(info, password, operation, provider);
    }

    <T> T withConnection(ConnectionInfo info, String password, Operation<T> operation,
        ConnectionProvider selectedProvider) {
        ConnectionInfo safe = validate(info, password);
        if (!permits.tryAcquire()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "数据源连接繁忙，请稍后重试");
        }
        try (Connection connection = selectedProvider.open(safe, password)) {
            connection.setReadOnly(true);
            return operation.apply(connection);
        } catch (TooManyResults ex) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "数据源元数据过多，无法完整返回");
        } catch (ResponseStatusException ex) {
            if (ex.getStatusCode().value() == 422) throw ex;
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "数据源连接或元数据读取失败");
        } catch (SQLException | RuntimeException ex) {
            // Driver errors may contain passwords, URLs, server messages, or SQL text.
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "数据源连接或元数据读取失败");
        } finally {
            permits.release();
        }
    }

    /** The connection could not be opened, so nothing was sent. */
    static final class OpenFailed extends RuntimeException {
        OpenFailed(SQLException cause) { super(cause); }
    }

    /**
     * A write-capable connection for the one statement the datasource domain executes itself. Unlike
     * {@link #withConnection} it does not force read-only and lets SQL errors reach the caller, who alone
     * knows whether a failed statement left the target changed. Validation, the host allow-list and the
     * connection permit are the same.
     */
    <T> T withWriteConnection(ConnectionInfo info, String password, Operation<T> operation,
        ConnectionProvider selectedProvider) throws SQLException {
        ConnectionInfo safe = validate(info, password);
        if (!permits.tryAcquire()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "数据源连接繁忙，请稍后重试");
        }
        try (Connection connection = openOrFail(safe, password, selectedProvider)) {
            return operation.apply(connection);
        } finally {
            permits.release();
        }
    }

    private static Connection openOrFail(ConnectionInfo safe, String password, ConnectionProvider selectedProvider) {
        try {
            return selectedProvider.open(safe, password);
        } catch (SQLException ex) {
            throw new OpenFailed(ex);
        }
    }

    private ConnectionInfo validate(ConnectionInfo info, String password) {
        if (info == null || password == null || password.length() > 4096
            || info.port() < 1 || info.port() > 65535 || info.sslMode() == null
            || !SSL_MODES.contains(info.sslMode())) {
            throw invalid();
        }
        String host = canonicalHost(info.host());
        requireIdentifier(info.database());
        requireIdentifier(info.username());
        if (!allowed.contains(new Endpoint(host, info.port()))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "数据源连接目标未获允许");
        }
        return new ConnectionInfo(host, info.port(), info.database(), info.username(), info.sslMode());
    }

    private static Connection open(ConnectionInfo info, String password) throws SQLException {
        PGSimpleDataSource source = new PGSimpleDataSource();
        String host = info.host().contains(":") ? "[" + info.host() + "]" : info.host();
        source.setServerNames(new String[] {host});
        source.setPortNumbers(new int[] {info.port()});
        source.setDatabaseName(info.database());
        source.setSslMode(info.sslMode());
        source.setReadOnly(true);
        source.setConnectTimeout(3);
        source.setSocketTimeout(5);
        source.setLoginTimeout(5);
        source.setQueryTimeout(5);
        source.setCancelSignalTimeout(2);
        return source.getConnection(info.username(), password);
    }

    private static Set<Endpoint> parseAllowedHosts(String config) {
        if (config == null || config.isBlank()) return Set.of();
        Set<Endpoint> endpoints = new HashSet<>();
        for (String entry : config.split(",", -1)) {
            String value = entry.trim();
            int separator = value.lastIndexOf(':');
            if (separator < 1 || separator == value.length() - 1) throw invalidConfiguration();
            String host = value.substring(0, separator);
            if (host.contains(":") && !(host.startsWith("[") && host.endsWith("]"))) {
                throw invalidConfiguration();
            }
            try {
                int port = Integer.parseInt(value.substring(separator + 1));
                if (port < 1 || port > 65535) throw invalidConfiguration();
                endpoints.add(new Endpoint(canonicalHost(host), port));
            } catch (NumberFormatException | ResponseStatusException ex) {
                throw invalidConfiguration();
            }
        }
        return Set.copyOf(endpoints);
    }

    private static String canonicalHost(String raw) {
        if (raw == null || raw.isEmpty() || raw.length() > 253 || !raw.equals(raw.trim())) throw invalid();
        String host = raw;
        if (host.startsWith("[") && host.endsWith("]")) host = host.substring(1, host.length() - 1);
        if (host.contains(":")) {
            if (!host.matches("[0-9A-Fa-f:.]+")) throw invalid();
            try {
                InetAddress address = InetAddress.getByName(host);
                if (!(address instanceof Inet6Address)) throw invalid();
                return address.getHostAddress().toLowerCase(Locale.ROOT);
            } catch (UnknownHostException ex) {
                throw invalid();
            }
        }
        if (!host.matches("[A-Za-z0-9.-]+")) throw invalid();
        for (String label : host.split("\\.", -1)) {
            if (label.isEmpty() || label.length() > 63 || label.startsWith("-") || label.endsWith("-")) {
                throw invalid();
            }
        }
        if (host.matches("[0-9.]+")) {
            String[] octets = host.split("\\.", -1);
            if (octets.length != 4) throw invalid();
            for (String octet : octets) {
                if (octet.length() > 3 || (octet.length() > 1 && octet.startsWith("0"))
                    || Integer.parseInt(octet) > 255) throw invalid();
            }
        }
        return host.toLowerCase(Locale.ROOT);
    }

    private static void requireIdentifier(String value) {
        if (value == null || value.isEmpty() || value.length() > 255
            || value.codePoints().anyMatch(Character::isISOControl)) throw invalid();
    }

    private static String pattern(DatabaseMetaData metadata, String literal) throws SQLException {
        String escape = metadata.getSearchStringEscape();
        if (escape == null || escape.isEmpty()) throw new SQLException("Unsupported metadata escape");
        return literal.replace(escape, escape + escape).replace("%", escape + "%").replace("_", escape + "_");
    }

    private static Integer integer(ResultSet rows, String column) throws SQLException {
        int result = rows.getInt(column);
        return rows.wasNull() ? null : result;
    }

    private static <T> void add(List<T> values, T value) {
        if (values.size() >= MAX_RESULTS || value == null) throw tooManyResults();
        values.add(value);
    }

    private static TooManyResults tooManyResults() {
        return new TooManyResults();
    }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "数据源连接信息无效");
    }

    private static IllegalArgumentException invalidConfiguration() {
        return new IllegalArgumentException("数据源连接允许列表配置无效");
    }
}
