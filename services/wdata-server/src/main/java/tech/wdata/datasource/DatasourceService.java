package tech.wdata.datasource;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.DateTimeException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceModels.Datasource;
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.datasource.DatasourceModels.ListQuery;
import tech.wdata.datasource.DatasourceModels.Page;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;
import tech.wdata.datasource.PgDatasourceConnector.TableInfo;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectModels.Project;
import tech.wdata.security.IdentityClient.Principal;

/** Tenant-wide source management and project-scoped access to its metadata. */
@Service
public class DatasourceService {
    private static final String QUERY = "da:dataSource:query";
    private static final String ASSIGN = "da:dataSource:assign";
    private static final Set<String> TYPES = Set.of("PostgreSQL", "Doris");
    private static final Map<String, String> SORTS = Map.of(
        "id,asc", " ORDER BY d.id ASC",
        "id,desc", " ORDER BY d.id DESC",
        "createTime,asc", " ORDER BY d.create_time ASC,d.id ASC",
        "createTime,desc", " ORDER BY d.create_time DESC,d.id DESC",
        "updateTime,asc", " ORDER BY d.update_time ASC,d.id ASC",
        "updateTime,desc", " ORDER BY d.update_time DESC,d.id DESC");
    private static final Pattern PORT_PATTERN = Pattern.compile("[1-9][0-9]{0,4}");
    private static final Pattern POSITIVE_ID_PATTERN = Pattern.compile("[1-9][0-9]{0,18}");
    private static final String SOURCE_FIELDS = "SELECT d.*, d.datasource_config->>'dbname' AS dbname, "
        + "d.datasource_config->>'sid' AS schema_name, d.datasource_config->>'username' AS db_user, "
        + "d.datasource_config->>'sslMode' AS ssl_mode, ";
    private static final String SELECT = SOURCE_FIELDS + "EXISTS (SELECT 1 FROM wdata_datasource_secret s "
        + "WHERE s.tenant_id=d.tenant_id AND s.datasource_id=d.id) AS has_secret FROM da_datasource d ";
    // Configuration and ciphertext must come from one MVCC snapshot, even if a credential rotates concurrently.
    private static final String SELECT_WITH_SECRET = SOURCE_FIELDS
        + "s.secret_bytes, (s.secret_bytes IS NOT NULL) AS has_secret FROM da_datasource d "
        + "LEFT JOIN wdata_datasource_secret s ON s.tenant_id=d.tenant_id AND s.datasource_id=d.id ";
    private static final RowMapper<Source> SOURCE = DatasourceService::readSource;
    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final ProjectAccess projects;
    private final DatasourceSecrets secrets;
    private final PgDatasourceConnector connector;
    private final DorisDatasourceConnector doris;

    public DatasourceService(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions,
        ProjectAccess projects, DatasourceSecrets secrets, PgDatasourceConnector connector) {
        this(jdbc, transactions, projects, secrets, connector, new DorisDatasourceConnector(connector));
    }

    @Autowired
    public DatasourceService(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions,
        ProjectAccess projects, DatasourceSecrets secrets, PgDatasourceConnector connector, DorisDatasourceConnector doris) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.projects = projects;
        this.secrets = secrets;
        this.connector = connector;
        this.doris = doris;
    }

    private record Source(long id, String name, String type, String host, int port, String database,
        String schema, String username, String sslMode, String description, String remark, String validFlag,
        long creatorId, String createBy, java.time.Instant createTime, String updateBy,
        java.time.Instant updateTime, long version, boolean hasSecret) {
        ConnectionInfo connection() { return new ConnectionInfo(host, port, database, username, sslMode); }
    }

    private record Prepared(Source current, List<Long> previousProjects, String password) {}
    private record Metadata(Source source, String password) {}
    private record SecretSnapshot(Source source, byte[] encrypted) {}

    private static Source readSource(ResultSet rs, int row) throws SQLException {
        return new Source(rs.getLong("id"), rs.getString("datasource_name"), rs.getString("datasource_type"),
            rs.getString("ip"), rs.getInt("port"), rs.getString("dbname"), rs.getString("schema_name"),
            rs.getString("db_user"), rs.getString("ssl_mode"), rs.getString("description"), rs.getString("remark"),
            rs.getString("valid_flag"), rs.getLong("creator_id"), rs.getString("create_by"),
            rs.getTimestamp("create_time").toInstant(), rs.getString("update_by"),
            rs.getTimestamp("update_time").toInstant(), rs.getLong("version"), rs.getBoolean("has_secret"));
    }

    public Page<Datasource> list(Principal principal, String name, int page, int size) {
        return list(principal, name, null, page, size);
    }

    public Page<Datasource> list(Principal principal, String name, String type, int page, int size) {
        return list(principal, name, type, page, size, null);
    }

    public Page<Datasource> list(Principal principal, String name, String type, int page, int size, String sort) {
        return list(principal, new ListQuery(name, type, null, null, null, null, null, page, size, sort));
    }

    public Page<Datasource> list(Principal principal, ListQuery query) {
        principal.require("da:dataSource:list");
        if (query == null) throw bad("分页或筛选条件无效");
        int page = query.page();
        int size = query.size();
        String name = query.name();
        String type = query.type();
        String ip = query.ip();
        String port = query.port();
        String description = query.description();
        String createTime = query.createTime();
        String ids = query.ids();
        String orderBy = orderBy(query.sort());
        if (page < 1 || size < 1 || size > 100 || (long) page * size > 1_000_000
            || (name != null && name.length() > 128)
            || (ip != null && ip.length() > 253)
            || (description != null && description.length() > 512)) {
            throw bad("分页或筛选条件无效");
        }
        MapSqlParameterSource args = args(principal).addValue("limit", size).addValue("offset", (page - 1) * size);
        StringBuilder where = new StringBuilder(" WHERE d.tenant_id=:tenant AND d.del_flag='0'");
        if (name != null && !name.isBlank()) {
            where.append(" AND d.datasource_name ILIKE :name ESCAPE '\\'");
            args.addValue("name", "%" + escapeLike(name.trim()) + "%");
        }
        if (type != null && !type.isEmpty()) {
            where.append(" AND d.datasource_type IN (:types)");
            args.addValue("types", parseTypes(type));
        }
        if (ip != null && !ip.isBlank()) {
            where.append(" AND lower(d.ip)=:ip");
            args.addValue("ip", ip.toLowerCase(Locale.ROOT));
        }
        if (port != null && !port.isBlank()) {
            where.append(" AND d.port=:port");
            args.addValue("port", parsePort(port));
        }
        if (description != null && !description.isBlank()) {
            where.append(" AND d.description=:description");
            args.addValue("description", description);
        }
        if (createTime != null && !createTime.isBlank()) {
            OffsetDateTime[] range = parseCreateTime(createTime);
            if (range.length == 1) {
                where.append(" AND d.create_time=:createTime");
                args.addValue("createTime", range[0]);
            } else {
                where.append(" AND d.create_time>=:createTimeStart AND d.create_time<=:createTimeEnd");
                args.addValue("createTimeStart", range[0]).addValue("createTimeEnd", range[1]);
            }
        }
        if (ids != null && !ids.isBlank()) {
            where.append(" AND d.id IN (:ids)");
            args.addValue("ids", parseIds(ids));
        }
        Long count = jdbc.queryForObject("SELECT count(*) FROM da_datasource d" + where, args, Long.class);
        // The ORDER BY clause comes strictly from the whitelist map above, never from request text.
        List<Source> rows = jdbc.query(SELECT + where + orderBy + " LIMIT :limit OFFSET :offset", args, SOURCE);
        return new Page<>(rows.stream().map(source -> expose(principal, source)).toList(), count == null ? 0 : count);
    }

    /** Blank keeps the default descending order; anything else must be one of the six whitelisted values. */
    private static String orderBy(String sort) {
        if (sort == null || sort.isBlank()) return SORTS.get("createTime,desc");
        String clause = SORTS.get(sort);
        if (clause == null) throw bad("分页或筛选条件无效");
        return clause;
    }

    private static List<String> parseTypes(String type) {
        if (type.length() > 128) throw bad("数据源类型无效");
        String[] parts = type.split(",", -1);
        if (parts.length > 10) throw bad("数据源类型无效");
        Set<String> types = new LinkedHashSet<>();
        for (String part : parts) {
            if (!TYPES.contains(part)) throw bad("数据源类型无效");
            types.add(part);
        }
        return List.copyOf(types);
    }

    private static int parsePort(String port) {
        if (!PORT_PATTERN.matcher(port).matches()) throw bad("分页或筛选条件无效");
        int value = Integer.parseInt(port);
        if (value < 1 || value > 65535) throw bad("分页或筛选条件无效");
        return value;
    }

    private static OffsetDateTime[] parseCreateTime(String createTime) {
        String[] parts = createTime.split(",", -1);
        if (parts.length == 1) return new OffsetDateTime[] { parseUtcTimestamp(parts[0]) };
        if (parts.length == 2) {
            OffsetDateTime start = parseUtcTimestamp(parts[0]);
            OffsetDateTime end = parseUtcTimestamp(parts[1]);
            if (start.isAfter(end)) throw bad("分页或筛选条件无效");
            return new OffsetDateTime[] { start, end };
        }
        throw bad("分页或筛选条件无效");
    }

    private static OffsetDateTime parseUtcTimestamp(String value) {
        if (value.isEmpty() || !value.equals(value.trim())) throw bad("分页或筛选条件无效");
        try {
            OffsetDateTime parsed = OffsetDateTime.parse(value);
            OffsetDateTime utc = parsed.withOffsetSameInstant(ZoneOffset.UTC);
            if (parsed.getYear() < 1 || parsed.getYear() > 9999 || utc.getYear() < 1 || utc.getYear() > 9999) {
                throw bad("分页或筛选条件无效");
            }
            return utc;
        } catch (DateTimeException ex) {
            throw bad("分页或筛选条件无效");
        }
    }

    private static List<Long> parseIds(String ids) {
        String[] parts = ids.split(",", -1);
        if (parts.length > 100) throw bad("分页或筛选条件无效");
        Set<Long> parsed = new LinkedHashSet<>();
        for (String part : parts) {
            if (!POSITIVE_ID_PATTERN.matcher(part).matches()) throw bad("分页或筛选条件无效");
            try {
                long value = Long.parseLong(part);
                if (value <= 0) throw bad("分页或筛选条件无效");
                parsed.add(value);
            } catch (NumberFormatException ex) {
                throw bad("分页或筛选条件无效");
            }
        }
        return List.copyOf(parsed);
    }

    public Datasource get(Principal principal, long id) {
        principal.require(QUERY);
        return expose(principal, source(principal, id, false));
    }

    public String create(Principal principal, Input input) {
        principal.require("da:dataSource:add");
        validate(input);
        if (input.id() != null) throw bad("新增数据源不能指定编号");
        String password = requirePassword(input.password());
        List<Long> selected = projectIds(input.projectIds());
        checkProjects(principal, selected, false);
        checkDuplicate(principal, input, null);
        if ("1".equals(input.validFlag())) {
            principal.require("da:dataSource:test");
            connectorFor(input.datasourceType()).test(connection(input), password);
        }
        try {
            return transactions.execute(tx -> {
                checkProjects(principal, selected, true);
                Long id = jdbc.queryForObject("INSERT INTO da_datasource (tenant_id,datasource_name,"
                    + "datasource_type,datasource_config,ip,port,description,valid_flag,remark,"
                    + "create_by,creator_id,update_by,updater_id) VALUES (:tenant,:name,:type,"
                    + "jsonb_build_object('dbname',:database,'sid',:schema,'username',:dbuser,'sslMode',:ssl),"
                    + ":host,:port,:description,:valid,:remark,:actor,:user,:actor,:user) RETURNING id",
                    values(principal, input), Long.class);
                if (id == null) throw new IllegalStateException("Data source insert returned no id");
                jdbc.update("INSERT INTO wdata_datasource_secret (tenant_id,datasource_id,secret_bytes) "
                    + "VALUES (:tenant,:id,:secret)", args(principal).addValue("id", id)
                    .addValue("secret", secrets.encrypt(principal.tenantId(), id, password)));
                applyProjects(principal, id, List.of(), selected);
                return Long.toString(id);
            });
        } catch (DataIntegrityViolationException ex) {
            throw conflict("数据源名称或连接配置已存在");
        }
    }

    public void update(Principal principal, long id, Input input) {
        principal.require("da:dataSource:edit");
        validate(input);
        if (input.id() != null && !input.id().equals(Long.toString(id))) throw bad("数据源编号不一致");
        List<Long> selected = projectIds(input.projectIds());
        Prepared prepared = prepareEdit(principal, id, input);
        checkProjects(principal, selected, false);
        checkDuplicate(principal, input, id);
        if ("1".equals(input.validFlag())) {
            principal.require("da:dataSource:test");
            connectorFor(input.datasourceType()).test(connection(input), prepared.password());
        }
        try {
            transactions.executeWithoutResult(tx -> {
                List<Long> snapshot = projectIdsFor(principal, id);
                checkProjects(principal, union(snapshot, selected), true);
                Source current = source(principal, id, true);
                requireOwnerWhenUnassigned(principal, current, snapshot);
                List<Long> locked = projectIdsFor(principal, id);
                if (!snapshot.equals(locked) || current.version() != prepared.current().version()
                    || !prepared.previousProjects().equals(locked)) {
                    throw conflict("数据源或项目分配已变化，请刷新后重试");
                }
                checkImmutable(current, input);
                checkPasswordTarget(current, input);
                jdbc.update("UPDATE da_datasource SET datasource_name=:name,"
                    + "datasource_config=jsonb_build_object('dbname',:database,'sid',:schema,"
                    + "'username',:dbuser,'sslMode',:ssl),ip=:host,port=:port,description=:description,"
                    + "valid_flag=:valid,remark=:remark,update_by=:actor,updater_id=:user,"
                    + "update_time=CURRENT_TIMESTAMP,version=version+1 "
                    + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                    values(principal, input).addValue("id", id));
                if (hasPassword(input.password())) {
                    int changed = jdbc.update("UPDATE wdata_datasource_secret SET secret_bytes=:secret "
                        + "WHERE tenant_id=:tenant AND datasource_id=:id", args(principal).addValue("id", id)
                        .addValue("secret", secrets.encrypt(principal.tenantId(), id, input.password())));
                    if (changed != 1) throw conflict("数据源凭据不可用");
                }
                applyProjects(principal, id, locked, selected);
            });
        } catch (DataIntegrityViolationException ex) {
            throw conflict("数据源名称或连接配置已存在");
        }
    }

    public void delete(Principal principal, long id) {
        delete(principal, Long.toString(id));
    }

    public void changeStatus(Principal principal, long id, String validFlag) {
        principal.require("da:dataSource:edit");
        if (!"0".equals(validFlag) && !"1".equals(validFlag)) throw bad("表单字段无效，请检查后重试");
        SecretSnapshot snapshot = secretSnapshot(principal, id);
        Source current = snapshot.source();
        List<Long> assigned = projectIdsFor(principal, id);
        requireOwnerWhenUnassigned(principal, current, assigned);
        checkProjects(principal, assigned, false);
        if (validFlag.equals(current.validFlag())) return;
        if ("1".equals(validFlag)) {
            principal.require("da:dataSource:test");
            connectorFor(current.type()).test(current.connection(), decrypt(principal, snapshot));
        }
        transactions.executeWithoutResult(tx -> {
            List<Long> before = projectIdsFor(principal, id);
            checkProjects(principal, before, true);
            Source locked = source(principal, id, true);
            requireOwnerWhenUnassigned(principal, locked, before);
            List<Long> after = projectIdsFor(principal, id);
            if (!before.equals(after) || locked.version() != current.version() || !assigned.equals(after)) {
                throw conflict("数据源或项目分配已变化，请刷新后重试");
            }
            jdbc.update("UPDATE da_datasource SET valid_flag=:valid,update_by=:actor,updater_id=:user,"
                + "update_time=CURRENT_TIMESTAMP,version=version+1 "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                args(principal).addValue("id", id).addValue("valid", validFlag));
        });
    }

    public void test(Principal principal, Input input) {
        principal.require("da:dataSource:test");
        validate(input);
        List<Long> selected = projectIds(input.projectIds());
        checkProjects(principal, selected, false);
        String password;
        Prepared previous = null;
        if (input.id() == null) {
            principal.require("da:dataSource:add");
            password = requirePassword(input.password());
        } else {
            principal.require("da:dataSource:edit");
            previous = prepareEdit(principal, positiveId(input.id()), input);
            password = previous.password();
        }
        connectorFor(input.datasourceType()).test(connection(input), password);
        checkProjects(principal, selected, false);
        if (previous != null) {
            checkProjects(principal, previous.previousProjects(), false);
            Source current = source(principal, previous.current().id(), false);
            if (current.version() != previous.current().version()
                || !projectIdsFor(principal, current.id()).equals(previous.previousProjects())) {
                throw conflict("数据源或项目分配已变化，请重新测试");
            }
        }
    }

    public List<String> schemas(Principal principal, long projectId, long id) {
        Metadata metadata = metadata(principal, projectId, id);
        List<String> found = connectorFor(metadata.source().type()).schemas(metadata.source().connection(), metadata.password());
        recheckMetadata(principal, projectId, metadata.source());
        return found.stream().filter(metadata.source().schema()::equals).toList();
    }

    public List<TableInfo> tables(Principal principal, long projectId, long id, String schema) {
        Metadata metadata = metadata(principal, projectId, id);
        requireSchema(metadata.source(), schema);
        List<TableInfo> found = connectorFor(metadata.source().type()).tables(metadata.source().connection(), metadata.password(), schema);
        recheckMetadata(principal, projectId, metadata.source());
        return found;
    }

    public List<ColumnInfo> columns(Principal principal, long projectId, long id, String schema, String table) {
        Metadata metadata = metadata(principal, projectId, id);
        requireSchema(metadata.source(), schema);
        if (table == null || table.isBlank() || table.length() > 63 || hasControl(table)) {
            throw bad("表名无效");
        }
        List<ColumnInfo> found = connectorFor(metadata.source().type()).columns(metadata.source().connection(), metadata.password(), schema, table);
        recheckMetadata(principal, projectId, metadata.source());
        return found;
    }

    /** A datasource of this tenant that the caller may discover metadata for inside a project. */
    public record Discoverable(long id, String name, String type, String database) {}

    /** Whether a table exists in the datasource's database and, if so, its columns by name and type. */
    public record TableShape(boolean present, List<ColumnShape> columns) {}

    public record ColumnShape(String name, String type) {}

    /** How a CREATE TABLE ended, with a reason that never carries credentials or driver text. */
    public record CreateTableResult(DorisDatasourceConnector.Outcome outcome, String reason) {}

    /** One column the caller is allowed to discover, with what another domain records about it. */
    public record DiscoveredColumn(String datasourceName, String datasourceType, String tableName, String columnName,
        String columnType) {}

    /**
     * The datasources another domain may offer for discovery in a project: enabled and validly assigned to
     * it, behind the same project check as the discovery endpoints. Callers never read the datasource
     * tables themselves.
     */
    public List<Discoverable> discoverable(Principal principal, long projectId) {
        Project project = projects.require(principal, projectId, QUERY, false);
        if (!"1".equals(project.validFlag())) throw notFound();
        return jdbc.query("SELECT d.id, d.datasource_name, d.datasource_type, d.datasource_config->>'dbname' "
            + "AS dbname FROM da_datasource d WHERE d.tenant_id=:tenant AND d.del_flag='0' "
            + "AND d.valid_flag='1' AND EXISTS (SELECT 1 FROM da_datasource_project_rel r "
            + "WHERE r.tenant_id=d.tenant_id AND r.datasource_id=d.id AND r.project_id=:project "
            + "AND r.valid_flag='1') ORDER BY d.datasource_name, d.id",
            args(principal).addValue("project", projectId),
            (rs, row) -> new Discoverable(rs.getLong("id"), rs.getString("datasource_name"),
                rs.getString("datasource_type"), rs.getString("dbname")));
    }

    /**
     * Whether the caller may discover {@code table.column} of a datasource in a project, answered with the
     * column's type. Same checks as {@link #columns}, with the datasource's own configured schema, and the
     * caller learns nothing about a column it may not discover: a refusal surfaces as the same 404.
     */
    public DiscoveredColumn discoverColumn(Principal principal, long projectId, long id, String table,
        String column) {
        Metadata metadata = metadata(principal, projectId, id);
        String schema = metadata.source().schema();
        requireSchema(metadata.source(), schema);
        if (table == null || table.isBlank() || table.length() > 63 || hasControl(table)) throw bad("表名无效");
        List<ColumnInfo> found = connectorFor(metadata.source().type()).columns(metadata.source().connection(),
            metadata.password(), schema, table);
        recheckMetadata(principal, projectId, metadata.source());
        if (column == null || column.isBlank() || hasControl(column)
            || found.stream().noneMatch(info -> info.name().equals(column))) {
            throw notFound();
        }
        ColumnInfo info = found.stream().filter(item -> item.name().equals(column)).findFirst().orElseThrow();
        return new DiscoveredColumn(metadata.source().name(), metadata.source().type(), table, column,
            info.type());
    }

    /** Whether {@code table} exists in the datasource's own database, and its columns; read-only. */
    public TableShape tableShape(Principal principal, long projectId, long id, String table) {
        Metadata metadata = metadata(principal, projectId, id);
        String schema = metadata.source().schema();
        requireSchema(metadata.source(), schema);
        if (table == null || table.isBlank() || table.length() > 63 || hasControl(table)) throw bad("表名无效");
        DatasourceConnector connector = connectorFor(metadata.source().type());
        boolean present = connector.tables(metadata.source().connection(), metadata.password(), schema).stream()
            .anyMatch(info -> info.name().equals(table));
        // Drivers report DECIMAL and VARCHAR without their precision; size and scale ride in other columns.
        List<ColumnShape> columns = present
            ? connector.columns(metadata.source().connection(), metadata.password(), schema, table).stream()
                .map(info -> new ColumnShape(info.name(), shapedType(info))).toList()
            : List.of();
        recheckMetadata(principal, projectId, metadata.source());
        return new TableShape(present, columns);
    }

    /** The type as a statement writes it: the bare name, with precision and scale where the type has them. */
    static String shapedType(ColumnInfo info) {
        String type = info.type() == null ? "" : info.type().toLowerCase(Locale.ROOT);
        Integer size = info.size();
        if (size == null) return type;
        return switch (type) {
            case "decimal", "decimalv3", "numeric" -> info.scale() == null ? type + "(" + size + ")"
                : type + "(" + size + "," + info.scale() + ")";
            case "char", "varchar", "character varying", "bpchar" -> type + "(" + size + ")";
            default -> type;
        };
    }

    /** A second statement, a statement for another database, or anything but a plain CREATE TABLE. */
    private static final java.util.regex.Pattern CREATE_HEADER = java.util.regex.Pattern.compile(
        "^CREATE\\s+TABLE\\s+`([^`]+)`\\.`([A-Za-z_][A-Za-z0-9_]{0,62})`\\s*\\(",
        java.util.regex.Pattern.CASE_INSENSITIVE);
    private static final java.util.regex.Pattern FORBIDDEN = java.util.regex.Pattern.compile(
        "\\b(DROP|DELETE|TRUNCATE|INSERT|UPDATE|ALTER|GRANT|REVOKE|SELECT|INTO|OUTFILE|LOAD|EXPORT|ADMIN|KILL|USE)\\b",
        java.util.regex.Pattern.CASE_INSENSITIVE);

    /**
     * Runs one CREATE TABLE for the datasource's own database, behind the same checks as discovery and
     * re-checked right before sending. The statement must create exactly one table in that database; the
     * datasource domain never trusts the caller's SQL for anything else.
     */
    public CreateTableResult createTable(Principal principal, long projectId, long id, String ddl) {
        Metadata metadata = metadata(principal, projectId, id);
        if (!"Doris".equals(metadata.source().type())) throw bad("只有 Doris 数据源可以执行建表");
        requireCreateStatement(ddl, metadata.source().database());
        recheckMetadata(principal, projectId, metadata.source());
        DorisDatasourceConnector.Execution execution = connectorFor("Doris").executeCreateTable(
            metadata.source().connection(), metadata.password(), ddl.strip());
        recheckMetadata(principal, projectId, metadata.source());
        return new CreateTableResult(execution.outcome(), execution.reason());
    }

    private static void requireCreateStatement(String ddl, String database) {
        String text = ddl == null ? "" : ddl.strip();
        if (text.endsWith(";")) text = text.substring(0, text.length() - 1).stripTrailing();
        if (text.contains(";") || text.length() > 20000) throw bad("只接受一条建表语句");
        java.util.regex.Matcher header = CREATE_HEADER.matcher(text);
        if (!header.find() || !header.group(1).equals(database)) throw bad("建表语句只能针对该数据源配置的库");
        // Comments are free text; the statement outside them must contain nothing but the CREATE TABLE.
        String outsideComments = text.replaceAll("\"(?:[^\"\\\\]|\\\\.)*\"", "");
        if (FORBIDDEN.matcher(outsideComments).find()
            || outsideComments.split("(?i)\\bCREATE\\b", -1).length != 2) {
            throw bad("只接受建表语句");
        }
    }

    /** The row cap of the read-only query entry: callers ask for at most one thousand rows. */
    static final int MAX_SELECT_ROWS = 1000;

    /**
     * The one entry that reads a datasource's data, for preview, the query page, quality checks and
     * spot checks. Same checks as discovery, before and after execution; the statement rules of
     * {@link SelectRules} decide inside this domain, and the result is classified, never raw.
     */
    public SelectExecution select(Principal principal, long projectId, long id, String statement, int maxRows) {
        Metadata metadata = metadata(principal, projectId, id);
        String query = SelectRules.requireQueryStatement(statement);
        if (maxRows < 1 || maxRows > MAX_SELECT_ROWS) throw bad("行数上限无效");
        SelectExecution execution = connectorFor(metadata.source().type()).executeSelect(
            metadata.source().connection(), metadata.password(), metadata.source().schema(), query, maxRows);
        recheckMetadata(principal, projectId, metadata.source());
        return execution;
    }

    /**
     * Validates a WHERE fragment in this domain, before another domain embeds it into its own
     * generated statement; the fragment is not a statement, so it cannot ride the wrapper.
     */
    public void requireFilterFragment(String fragment) {
        SelectRules.requireFilterFragment(fragment);
    }

    /** What an asynchronous run needs to discover one datasource without a caller. */
    public record InternalDatabase(long datasourceId, String name, String type, String database, String schema,
        List<String> schemas) {}

    /**
     * Discovery without a caller, for in-process asynchronous runs that carry no access token: an
     * async run passes the tenant recorded on its instance row and the datasource must be enabled
     * and still assigned to the recorded project. That is the whole check — nothing is relaxed
     * beyond dropping the caller, and this is not an HTTP endpoint.
     */
    public InternalDatabase discoverSchemasInternal(long tenantId, long datasourceId, long projectId) {
        Source current = sourceInternal(tenantId, datasourceId);
        if (!"1".equals(current.validFlag()) || !assignedToProject(tenantId, projectId, datasourceId)) {
            throw notFound();
        }
        String password;
        try {
            password = secrets.decrypt(tenantId, datasourceId, secretBytesInternal(tenantId, datasourceId));
        } catch (IllegalArgumentException ex) {
            throw conflict("数据源凭据不可用");
        }
        List<String> found = connectorFor(current.type()).schemas(current.connection(), password);
        return new InternalDatabase(datasourceId, current.name(), current.type(), current.database(),
            current.schema(), found.stream().filter(current.schema()::equals).toList());
    }

    /** One discovered table with its columns, for the metadata compare walk. */
    public record InternalTable(String name, String comment, List<PgDatasourceConnector.ColumnInfo> columns) {}

    /** One discovered database with its tables and columns, without a caller (see discoverSchemasInternal). */
    public record InternalTables(long datasourceId, String name, String type, String database, String schema,
        List<InternalTable> tables) {}

    /**
     * Table and column discovery without a caller: for the metadata compare walk, the datasource
     * must be enabled and still assigned to the project recorded on the instance row.
     */
    public InternalTables discoverTablesInternal(long tenantId, long datasourceId, long projectId) {
        Source current = sourceInternal(tenantId, datasourceId);
        if (!"1".equals(current.validFlag()) || !assignedToProject(tenantId, projectId, datasourceId)) {
            throw notFound();
        }
        String password;
        try {
            password = secrets.decrypt(tenantId, datasourceId, secretBytesInternal(tenantId, datasourceId));
        } catch (IllegalArgumentException ex) {
            throw conflict("数据源凭据不可用");
        }
        DatasourceConnector connector = connectorFor(current.type());
        String schema = current.schema();
        List<InternalTable> tables = new ArrayList<>();
        for (PgDatasourceConnector.TableInfo info : connector.tables(current.connection(), password, schema)) {
            tables.add(new InternalTable(info.name(), info.remarks(),
                connector.columns(current.connection(), password, schema, info.name())));
        }
        return new InternalTables(datasourceId, current.name(), current.type(), current.database(), schema, tables);
    }

    /**
     * The read-only query entry without a caller, for in-process asynchronous runs that carry no
     * access token (quality checks, spot checks of a recorded run): the same statement rules and
     * execution path as {@link #select}. The datasource must be enabled and still assigned to the
     * project recorded on the run, before and after the statement. Not an HTTP endpoint.
     */
    public SelectExecution selectInternal(long tenantId, long projectId, long datasourceId, String statement,
        int maxRows) {
        requireInternalTarget(tenantId, projectId, datasourceId);
        String query = SelectRules.requireQueryStatement(statement);
        if (maxRows < 1 || maxRows > MAX_SELECT_ROWS) throw bad("行数上限无效");
        Source current = sourceInternal(tenantId, datasourceId);
        SelectExecution execution = connectorFor(current.type()).executeSelect(current.connection(),
            internalPassword(tenantId, datasourceId), current.schema(), query, maxRows);
        requireInternalTarget(tenantId, projectId, datasourceId);
        return execution;
    }

    private void requireInternalTarget(long tenantId, long projectId, long datasourceId) {
        Source current = sourceInternal(tenantId, datasourceId);
        if (!"1".equals(current.validFlag()) || !assignedToProject(tenantId, projectId, datasourceId)) {
            throw notFound();
        }
    }

    private String internalPassword(long tenantId, long datasourceId) {
        try {
            return secrets.decrypt(tenantId, datasourceId, secretBytesInternal(tenantId, datasourceId));
        } catch (IllegalArgumentException ex) {
            throw conflict("数据源凭据不可用");
        }
    }

    /** What lineage needs about one table of a datasource: its node identity and its display labels. */
    public record LineageNode(String nodeId, String datasourceName, String datasourceType, String database,
        String schema, String table) {}

    /**
     * The lineage identity of a table the caller may discover in the project, built the same way as
     * {@link #lineageNodeInternal}: qData's identity, the datasource host and port followed by the
     * fully qualified table name ({@code host:port/database.schema.table}; Doris has
     * {@code host:port/database.table}). Checks and re-checks are those of the discovery endpoints.
     */
    public LineageNode lineageNode(Principal principal, long projectId, long datasourceId, String table) {
        Metadata metadata = metadata(principal, projectId, datasourceId);
        LineageNode node = lineageNode(metadata.source(), table);
        recheckMetadata(principal, projectId, metadata.source());
        return node;
    }

    /**
     * The same identity without a caller, for task runs that carry no access token: the datasource
     * must be enabled and still assigned to the project recorded on the run (same check as
     * {@link #discoverTablesInternal}). Not an HTTP endpoint.
     */
    public LineageNode lineageNodeInternal(long tenantId, long datasourceId, long projectId, String table) {
        Source current = sourceInternal(tenantId, datasourceId);
        if (!"1".equals(current.validFlag()) || !assignedToProject(tenantId, projectId, datasourceId)) {
            throw notFound();
        }
        return lineageNode(current, table);
    }

    private static LineageNode lineageNode(Source source, String table) {
        if (table == null || table.isBlank() || table.length() > 63 || hasControl(table)) throw bad("表名无效");
        String qualified = "Doris".equals(source.type())
            ? source.database() + "." + table
            : source.database() + "." + source.schema() + "." + table;
        return new LineageNode(source.host() + ":" + source.port() + "/" + qualified, source.name(), source.type(),
            source.database(), "Doris".equals(source.type()) ? null : source.schema(), table);
    }

    private Source sourceInternal(long tenantId, long id) {
        if (id <= 0) throw bad("数据源编号无效");
        try {
            return jdbc.queryForObject("SELECT d.*, d.datasource_config->>'dbname' AS dbname, "
                + "d.datasource_config->>'sid' AS schema_name, d.datasource_config->>'username' AS db_user, "
                + "d.datasource_config->>'sslMode' AS ssl_mode, (s.secret_bytes IS NOT NULL) AS has_secret "
                + "FROM da_datasource d LEFT JOIN wdata_datasource_secret s "
                + "ON s.tenant_id=d.tenant_id AND s.datasource_id=d.id "
                + "WHERE d.tenant_id=:tenant AND d.id=:id AND d.del_flag='0'",
                new MapSqlParameterSource("tenant", tenantId).addValue("id", id),
                (rs, row) -> readSource(rs, row));
        } catch (EmptyResultDataAccessException ex) {
            throw notFound();
        }
    }

    private byte[] secretBytesInternal(long tenantId, long id) {
        try {
            return jdbc.queryForObject("SELECT secret_bytes FROM wdata_datasource_secret "
                + "WHERE tenant_id=:tenant AND datasource_id=:id",
                new MapSqlParameterSource("tenant", tenantId).addValue("id", id), byte[].class);
        } catch (EmptyResultDataAccessException ex) {
            throw conflict("数据源凭据不可用");
        }
    }

    private boolean assignedToProject(long tenantId, long projectId, long id) {
        Long count = jdbc.queryForObject("SELECT count(*) FROM da_datasource_project_rel "
            + "WHERE tenant_id=:tenant AND project_id=:project AND datasource_id=:id AND valid_flag='1'",
            new MapSqlParameterSource("tenant", tenantId).addValue("project", projectId).addValue("id", id),
            Long.class);
        return count != null && count > 0;
    }

    private Prepared prepareEdit(Principal principal, long id, Input input) {
        SecretSnapshot snapshot = secretSnapshot(principal, id);
        Source current = snapshot.source();
        List<Long> assigned = projectIdsFor(principal, id);
        requireOwnerWhenUnassigned(principal, current, assigned);
        checkProjects(principal, assigned, false);
        checkImmutable(current, input);
        checkPasswordTarget(current, input);
        String password = hasPassword(input.password()) ? input.password() : decrypt(principal, snapshot);
        return new Prepared(current, assigned, password);
    }

    private Metadata metadata(Principal principal, long projectId, long id) {
        Project project = projects.require(principal, projectId, QUERY, false);
        if (!"1".equals(project.validFlag())) throw notFound();
        SecretSnapshot snapshot = secretSnapshot(principal, id);
        Source source = snapshot.source();
        if (!"1".equals(source.validFlag()) || !isAssigned(principal, projectId, id)) throw notFound();
        return new Metadata(source, decrypt(principal, snapshot));
    }

    private void recheckMetadata(Principal principal, long projectId, Source previous) {
        Project project = projects.require(principal, projectId, QUERY, false);
        Source current = source(principal, previous.id(), false);
        if (!"1".equals(project.validFlag()) || !"1".equals(current.validFlag())
            || !isAssigned(principal, projectId, current.id())) throw notFound();
        if (current.version() != previous.version()) throw conflict("数据源已变化，请重新查询");
    }

    private void requireSchema(Source source, String schema) {
        if (schema == null || !schema.equals(source.schema())) throw notFound();
    }

    private boolean isAssigned(Principal principal, long projectId, long id) {
        Long count = jdbc.queryForObject("SELECT count(*) FROM da_datasource_project_rel "
            + "WHERE tenant_id=:tenant AND project_id=:project AND datasource_id=:id AND valid_flag='1'",
            args(principal).addValue("project", projectId).addValue("id", id), Long.class);
        return count != null && count > 0;
    }

    private String decrypt(Principal principal, SecretSnapshot snapshot) {
        try {
            return secrets.decrypt(principal.tenantId(), snapshot.source().id(), snapshot.encrypted());
        } catch (IllegalArgumentException ex) {
            throw conflict("数据源凭据不可用");
        }
    }

    private SecretSnapshot secretSnapshot(Principal principal, long id) {
        if (id <= 0) throw bad("数据源编号无效");
        try {
            return jdbc.queryForObject(SELECT_WITH_SECRET
                + "WHERE d.tenant_id=:tenant AND d.id=:id AND d.del_flag='0'",
                args(principal).addValue("id", id),
                (rs, row) -> new SecretSnapshot(readSource(rs, row), rs.getBytes("secret_bytes")));
        } catch (EmptyResultDataAccessException ex) {
            throw notFound();
        }
    }

    private Source source(Principal principal, long id, boolean lock) {
        if (id <= 0) throw bad("数据源编号无效");
        try {
            return jdbc.queryForObject(SELECT + "WHERE d.tenant_id=:tenant AND d.id=:id AND d.del_flag='0'"
                + (lock ? " FOR UPDATE OF d" : ""), args(principal).addValue("id", id), SOURCE);
        } catch (EmptyResultDataAccessException ex) {
            throw notFound();
        }
    }

    private List<Long> projectIdsFor(Principal principal, long id) {
        return jdbc.queryForList("SELECT project_id FROM da_datasource_project_rel WHERE tenant_id=:tenant "
            + "AND datasource_id=:id AND valid_flag='1' ORDER BY project_id",
            args(principal).addValue("id", id), Long.class);
    }

    private Datasource expose(Principal principal, Source source) {
        List<String> visible = new ArrayList<>();
        for (long id : projectIdsFor(principal, source.id())) {
            try {
                projects.require(principal, id, QUERY, false);
                visible.add(Long.toString(id));
            } catch (ResponseStatusException ex) {
                if (ex.getStatusCode().value() != 403 && ex.getStatusCode().value() != 404) throw ex;
            }
        }
        return new Datasource(Long.toString(source.id()), source.name(), source.type(), source.host(), source.port(),
            source.database(), source.schema(), source.username(), source.sslMode(), source.description(),
            source.remark(), source.validFlag(), visible, source.hasSecret(), source.createBy(), source.createTime(),
            source.updateBy(), source.updateTime());
    }

    private void checkProjects(Principal principal, List<Long> ids, boolean lock) {
        for (long id : ids) {
            projects.require(principal, id, QUERY, lock);
            projects.require(principal, id, ASSIGN, false);
            if (!projects.isProjectAdmin(principal, id)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "需要关联项目的管理员权限");
            }
        }
    }

    /**
     * Pre-checks both duplicate conditions of this tenant's undeleted rows before the write, so the
     * two causes get distinct messages; a concurrent write between the check and the commit still
     * fails on the da_datasource_active_connection_uq index.
     */
    private void checkDuplicate(Principal principal, Input input, Long excludeId) {
        String exclude = excludeId == null ? "" : " AND id<>:id";
        MapSqlParameterSource name = args(principal).addValue("name", input.datasourceName().trim());
        if (excludeId != null) name.addValue("id", excludeId);
        Long sameName = jdbc.queryForObject("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant "
            + "AND del_flag='0' AND datasource_name=:name" + exclude, name, Long.class);
        if (sameName != null && sameName > 0) throw conflict("已存在同名数据源，请修改名称");
        // Each predicate mirrors one key expression of da_datasource_active_connection_uq.
        MapSqlParameterSource connection = args(principal)
            .addValue("type", input.datasourceType())
            .addValue("host", input.ip().toLowerCase(Locale.ROOT))
            .addValue("port", input.port())
            .addValue("database", input.database())
            .addValue("schema", input.schema())
            .addValue("dbuser", input.username());
        if (excludeId != null) connection.addValue("id", excludeId);
        Long sameConnection = jdbc.queryForObject("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant "
            + "AND del_flag='0' AND datasource_type=:type AND lower(ip)=:host AND port=:port "
            + "AND datasource_config->>'dbname'=:database AND datasource_config->>'sid'=:schema "
            + "AND datasource_config->>'username'=:dbuser" + exclude, connection, Long.class);
        if (sameConnection != null && sameConnection > 0) throw conflict("已存在相同连接信息的数据源");
    }

    private void requireOwnerWhenUnassigned(Principal principal, Source source, List<Long> assigned) {
        if (assigned.isEmpty() && !principal.superAdmin() && source.creatorId() != principal.userId()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "未分配的数据源仅允许创建者管理");
        }
    }

    private void applyProjects(Principal principal, long id, List<Long> previous, List<Long> selected) {
        List<Long> removed = previous.stream().filter(project -> !selected.contains(project)).toList();
        if (!removed.isEmpty()) {
            jdbc.update("UPDATE da_datasource_project_rel SET valid_flag='0',update_by=:actor,updater_id=:user,"
                + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND datasource_id=:id "
                + "AND project_id IN (:projects)", args(principal).addValue("id", id).addValue("projects", removed));
        }
        for (long project : selected) {
            if (previous.contains(project)) continue;
            jdbc.update("INSERT INTO da_datasource_project_rel (tenant_id,project_id,datasource_id,"
                + "valid_flag,create_by,creator_id,update_by,updater_id) "
                + "VALUES (:tenant,:project,:id,'1',:actor,:user,:actor,:user) "
                + "ON CONFLICT (tenant_id,project_id,datasource_id) DO UPDATE SET valid_flag='1',"
                + "update_by=:actor,updater_id=:user,update_time=CURRENT_TIMESTAMP",
                args(principal).addValue("id", id).addValue("project", project));
        }
    }

    private static void checkImmutable(Source source, Input input) {
        if (!source.type().equals(input.datasourceType()) || !source.database().equals(input.database())
            || !source.schema().equals(input.schema())) throw conflict("编辑时不能修改类型、数据库或 Schema");
    }

    private static void checkPasswordTarget(Source source, Input input) {
        boolean changed = !source.host().equalsIgnoreCase(input.ip()) || source.port() != input.port()
            || !source.username().equals(input.username()) || !source.sslMode().equals(input.sslMode());
        if (changed && !hasPassword(input.password())) throw bad("修改主机、端口、账号或 SSL 模式时请重新输入密码");
    }

    private DatasourceConnector connectorFor(String type) {
        if ("PostgreSQL".equals(type)) return connector;
        if ("Doris".equals(type)) return doris;
        throw bad("数据源类型无效");
    }

    private static ConnectionInfo connection(Input input) {
        return new ConnectionInfo(input.ip(), input.port(), input.database(), input.username(), input.sslMode());
    }

    private static List<Long> union(List<Long> a, List<Long> b) {
        TreeSet<Long> all = new TreeSet<>(a);
        all.addAll(b);
        return List.copyOf(all);
    }

    private static List<Long> projectIds(List<String> values) {
        if (values == null || values.size() > 100) throw bad("项目分配无效");
        Set<Long> ids = new TreeSet<>();
        for (String value : values) {
            if (!ids.add(positiveId(value))) throw bad("项目不能重复分配");
        }
        return List.copyOf(ids);
    }

    private static long positiveId(String value) {
        try {
            long id = Long.parseLong(value);
            if (id > 0) return id;
        } catch (NumberFormatException | NullPointerException ignored) { }
        throw bad("编号无效");
    }

    private static boolean hasPassword(String password) { return password != null && !password.isEmpty(); }
    private static String requirePassword(String password) {
        if (!hasPassword(password) || password.length() > 1024) throw bad("请输入数据源密码");
        return password;
    }

    private static void validate(Input input) {
        if (input == null || !validText(input.datasourceName(), 128) || (input.datasourceType() == null || !Set.of("PostgreSQL", "Doris").contains(input.datasourceType()))
            || !validText(input.ip(), 253) || !input.ip().matches("[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?")
            || input.ip().contains("..") || input.port() == null || input.port() < 1 || input.port() > 65535
            || !validText(input.database(), 63) || !validText(input.schema(), 63) || !validText(input.username(), 128)
            || input.sslMode() == null || !Set.of("disable", "require", "verify-full").contains(input.sslMode())
            || !validText(input.description(), 512) || (input.remark() != null && input.remark().length() > 512)
            || (input.password() != null && input.password().length() > 1024)
            || (!"0".equals(input.validFlag()) && !"1".equals(input.validFlag()))) throw bad("表单字段无效，请检查后重试");
        if ("Doris".equals(input.datasourceType()) && !input.database().equals(input.schema())) throw bad("Doris 库名与命名空间不一致");
        projectIds(input.projectIds());
    }

    private static boolean validText(String value, int max) {
        return value != null && !value.isBlank() && value.length() <= max && !hasControl(value);
    }
    private static boolean hasControl(String value) { return value.chars().anyMatch(Character::isISOControl); }
    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
    private static MapSqlParameterSource args(Principal principal) {
        return new MapSqlParameterSource("tenant", principal.tenantId()).addValue("user", principal.userId())
            .addValue("actor", principal.username());
    }
    private static MapSqlParameterSource values(Principal principal, Input input) {
        return args(principal).addValue("type", input.datasourceType()).addValue("name", input.datasourceName().trim())
            .addValue("host", input.ip().toLowerCase(Locale.ROOT))
            .addValue("port", input.port()).addValue("database", input.database()).addValue("schema", input.schema())
            .addValue("dbuser", input.username()).addValue("ssl", input.sslMode())
            .addValue("description", input.description()).addValue("remark", input.remark()).addValue("valid", input.validFlag());
    }

    /** Deletes every requested source in one transaction or none of them; a single id keeps the single-delete contract. */
    public void delete(Principal principal, String ids) {
        principal.require("da:dataSource:remove");
        List<Long> targets = parseDeleteIds(ids);
        transactions.executeWithoutResult(tx -> {
            List<Map<String, Object>> assigned = assignmentsFor(principal, targets);
            if (!assigned.isEmpty()) throw conflict(unassignMessage(assigned, targets.size()));
            // Ascending id order keeps concurrent batches from locking the same sources in opposite orders.
            List<Source> rows = new ArrayList<>();
            for (long id : targets) rows.add(source(principal, id, true));
            for (Source row : rows) requireOwnerWhenUnassigned(principal, row, List.of());
            // applyProjects writes assignments only while holding the source row lock, so re-read after locking.
            if (!assignmentsFor(principal, targets).isEmpty()) throw conflict("项目分配已变化，请刷新后重试");
            for (long id : targets) {
                jdbc.update("DELETE FROM wdata_datasource_secret WHERE tenant_id=:tenant AND datasource_id=:id",
                    args(principal).addValue("id", id));
                jdbc.update("UPDATE da_datasource SET del_flag='1',update_by=:actor,updater_id=:user,"
                    + "update_time=CURRENT_TIMESTAMP,version=version+1 WHERE tenant_id=:tenant AND id=:id",
                    args(principal).addValue("id", id));
            }
        });
    }

    private static List<Long> parseDeleteIds(String ids) {
        String[] parts = ids.split(",", -1);
        if (parts.length > 100) throw bad("数据源编号无效");
        Set<Long> parsed = new TreeSet<>();
        for (String part : parts) {
            if (!POSITIVE_ID_PATTERN.matcher(part).matches()) throw bad("数据源编号无效");
            try {
                parsed.add(Long.parseLong(part));
            } catch (NumberFormatException ex) {
                throw bad("数据源编号无效");
            }
        }
        return List.copyOf(parsed);
    }

    /** Valid project assignments of the given sources, ascending by source and project; the name is null for a deleted source. */
    private List<Map<String, Object>> assignmentsFor(Principal principal, List<Long> ids) {
        return jdbc.queryForList("SELECT r.datasource_id, r.project_id, d.datasource_name "
            + "FROM da_datasource_project_rel r LEFT JOIN da_datasource d "
            + "ON d.tenant_id=r.tenant_id AND d.id=r.datasource_id AND d.del_flag='0' "
            + "WHERE r.tenant_id=:tenant AND r.datasource_id IN (:ids) AND r.valid_flag='1' "
            + "ORDER BY r.datasource_id, r.project_id", args(principal).addValue("ids", ids));
    }

    /** A single id keeps the original message; a batch names this tenant's assigned sources, at most five. */
    private static String unassignMessage(List<Map<String, Object>> assigned, int requested) {
        String plain = "请先取消数据源的项目分配";
        if (requested == 1) return plain;
        Set<String> names = new LinkedHashSet<>();
        for (Map<String, Object> row : assigned) {
            if (row.get("datasource_name") != null) names.add(row.get("datasource_name").toString());
        }
        if (names.isEmpty()) return plain;
        String shown = String.join("、", names.stream().limit(5).toList());
        return names.size() > 5 ? plain + "：" + shown + "等 " + names.size() + " 个" : plain + "：" + shown;
    }

    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
    private static ResponseStatusException notFound() { return new ResponseStatusException(HttpStatus.NOT_FOUND, "数据源不存在或无权访问"); }
}
