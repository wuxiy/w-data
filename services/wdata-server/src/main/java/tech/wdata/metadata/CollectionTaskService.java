package tech.wdata.metadata;

import java.util.List;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.metadata.MetadataModels.Id;
import tech.wdata.metadata.MetadataModels.Instance;
import tech.wdata.metadata.MetadataModels.InstanceLog;
import tech.wdata.metadata.MetadataModels.InstanceQuery;
import tech.wdata.metadata.MetadataModels.Page;
import tech.wdata.metadata.MetadataModels.ScopeInput;
import tech.wdata.metadata.MetadataModels.Task;
import tech.wdata.metadata.MetadataModels.TaskInput;
import tech.wdata.metadata.MetadataModels.TaskQuery;
import tech.wdata.metadata.MetadataModels.TaskScope;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

import static tech.wdata.metadata.MetadataSupport.args;
import static tech.wdata.metadata.MetadataSupport.bad;
import static tech.wdata.metadata.MetadataSupport.conflict;
import static tech.wdata.metadata.MetadataSupport.escapeLike;
import static tech.wdata.metadata.MetadataSupport.notFound;
import static tech.wdata.metadata.MetadataSupport.of;
import static tech.wdata.metadata.MetadataSupport.ownerOf;
import static tech.wdata.metadata.MetadataSupport.parseId;

/** Collection tasks (menu 2725) and their instances (menu 2726), managed per tenant. */
@Service
public class CollectionTaskService {
    private static final String LIST = "mc:task:structured:list";
    private static final String QUERY = "mc:task:structured:query";
    private static final String ADD = "mc:task:structured:add";
    private static final String EDIT = "mc:task:structured:edit";
    private static final String INSTANCE_LIST = "mc:instance:structured:list";
    private static final String LOG_VIEW = "mc:instance:structured:log:view";
    private static final Map<String, String> SORTS = Map.of(
        "id,asc", " ORDER BY t.id ASC",
        "id,desc", " ORDER BY t.id DESC",
        "createTime,asc", " ORDER BY t.create_time ASC,t.id ASC",
        "createTime,desc", " ORDER BY t.create_time DESC,t.id DESC",
        "updateTime,asc", " ORDER BY t.update_time ASC,t.id ASC",
        "updateTime,desc", " ORDER BY t.update_time DESC,t.id DESC");
    private static final RowMapper<Task> TASK = (rs, row) -> new Task(rs.getString("id"), rs.getString("name"),
        rs.getString("datasource_id"), rs.getString("db_type"), rs.getString("leader"), rs.getString("collection_scope"),
        List.of(), rs.getString("description"), rs.getString("remark"), rs.getString("create_by"),
        of(rs, "create_time"), rs.getString("update_by"), of(rs, "update_time"));
    private static final RowMapper<Instance> INSTANCE = (rs, row) -> new Instance(rs.getString("id"),
        rs.getString("task_id"), rs.getString("task_name"), rs.getString("collection_scope"),
        rs.getString("trigger_by"), rs.getString("project_id"), rs.getInt("total_count"),
        integer(rs, "success_count"), integer(rs, "fail_count"), rs.getString("fail_cause"),
        integer(rs, "add_count"), integer(rs, "del_count"), integer(rs, "update_count"), of(rs, "start_time"),
        of(rs, "end_time"), integer(rs, "duration"), rs.getString("status"));

    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final IdentityClient identity;
    private final DatasourceService datasources;
    private final CollectionRunner runner;

    public CollectionTaskService(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions,
        IdentityClient identity, DatasourceService datasources, CollectionRunner runner) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.identity = identity;
        this.datasources = datasources;
        this.runner = runner;
    }

    private static Integer integer(java.sql.ResultSet rs, String column) {
        try {
            int value = rs.getInt(column);
            return rs.wasNull() ? null : value;
        } catch (java.sql.SQLException ex) {
            throw new IllegalStateException(ex);
        }
    }

    public Page<Task> list(Principal principal, TaskQuery query) {
        principal.require(LIST);
        int page = Math.max(1, query.page());
        int size = Math.min(100, Math.max(1, query.size()));
        String orderBy = SORTS.get(query.sort() == null || query.sort().isBlank() ? "createTime,desc" : query.sort());
        if (orderBy == null) throw bad("分页或筛选条件无效");
        MapSqlParameterSource args = args(principal).addValue("limit", size).addValue("offset", (page - 1) * size);
        StringBuilder where = new StringBuilder(" WHERE t.tenant_id=:tenant AND t.del_flag='0'");
        if (query.name() != null && !query.name().isBlank()) {
            where.append(" AND t.name ILIKE :name ESCAPE '\\'");
            args.addValue("name", "%" + escapeLike(query.name().trim()) + "%");
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM mc_task t" + where, args, Long.class);
        List<Task> rows = jdbc.query("SELECT t.* FROM mc_task t" + where + orderBy + " LIMIT :limit OFFSET :offset",
            args, TASK);
        return new Page<>(rows, total == null ? 0 : total);
    }

    public Task get(Principal principal, long id) {
        principal.require(QUERY);
        Task task = task(principal, id);
        List<TaskScope> scopes = jdbc.query("SELECT id, db_name, schema_name FROM mc_task_scope "
            + "WHERE tenant_id=:tenant AND task_id=:task AND del_flag='0' ORDER BY id",
            args(principal).addValue("task", id),
            (rs, row) -> new TaskScope(rs.getLong("id"), rs.getString("db_name"), rs.getString("schema_name")));
        return new Task(task.id(), task.name(), task.datasourceId(), task.dbType(), task.leaderUserId(),
            task.collectionScope(), scopes, task.description(), task.remark(), task.createBy(), task.createTime(),
            task.updateBy(), task.updateTime());
    }

    public Id create(Principal principal, long projectId, TaskInput input) {
        principal.require(ADD);
        validate(input);
        DatasourceService.Discoverable source = discoverable(principal, projectId, parseId(input.datasourceId()));
        long leader = input.leaderUserId() == null ? 0 : ownerOf(identity, principal, input.leaderUserId());
        return transactions.execute(status -> {
            long id;
            try {
                id = jdbc.queryForObject("INSERT INTO mc_task (tenant_id,name,datasource_id,db_type,leader,"
                    + "collection_scope,description,remark,create_by,creator_id,update_by,updater_id) "
                    + "VALUES (:tenant,:name,:datasource,:type,:leader,:scope,:description,:remark,"
                    + ":actor,:user,:actor,:user) RETURNING id", args(principal)
                    .addValue("name", input.name().trim()).addValue("datasource", source.id())
                    .addValue("type", source.type()).addValue("leader", leader)
                    .addValue("scope", input.collectionScope()).addValue("description", input.description())
                    .addValue("remark", input.remark()), Long.class);
            } catch (DataIntegrityViolationException ex) {
                throw conflict("采集任务已存在");
            }
            insertScopes(principal, id, input);
            return new Id(Long.toString(id));
        });
    }

    public void update(Principal principal, long projectId, long id, TaskInput input) {
        principal.require(EDIT);
        validate(input);
        task(principal, id);
        DatasourceService.Discoverable source = discoverable(principal, projectId, parseId(input.datasourceId()));
        long leader = input.leaderUserId() == null ? 0 : ownerOf(identity, principal, input.leaderUserId());
        transactions.executeWithoutResult(status -> {
            jdbc.update("UPDATE mc_task SET name=:name, datasource_id=:datasource, db_type=:type, leader=:leader, "
                + "collection_scope=:scope, description=:description, remark=:remark, update_by=:actor, "
                + "updater_id=:user, update_time=CURRENT_TIMESTAMP, version=version+1 "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", args(principal)
                .addValue("name", input.name().trim()).addValue("datasource", source.id())
                .addValue("type", source.type()).addValue("leader", leader)
                .addValue("scope", input.collectionScope()).addValue("description", input.description())
                .addValue("remark", input.remark()).addValue("id", id));
            jdbc.update("DELETE FROM mc_task_scope WHERE tenant_id=:tenant AND task_id=:id", args(principal)
                .addValue("id", id));
            insertScopes(principal, id, input);
        });
    }

    /** The trigger: one running instance per task is a database constraint; a second trigger is a 409. */
    public Id run(Principal principal, long projectId, long id) {
        principal.require(EDIT);
        Task task = task(principal, id);
        discoverable(principal, projectId, parseId(task.datasourceId()));
        // Leftover running rows of a previous process settle first, or they would block the index.
        settleStale(principal);
        long instance;
        try {
            instance = jdbc.queryForObject("INSERT INTO mc_task_instance (tenant_id,task_id,collection_scope,"
                + "trigger_by,project_id,create_by,creator_id,update_by,updater_id) "
                + "VALUES (:tenant,:task,:scope,:user,:project,:actor,:user,:actor,:user) RETURNING id",
                args(principal).addValue("task", id).addValue("scope", task.collectionScope())
                    .addValue("project", projectId), Long.class);
        } catch (DataIntegrityViolationException ex) {
            throw conflict("任务正在采集中，请等待本次采集结束");
        }
        runner.submit(principal.tenantId(), instance, id, parseId(task.datasourceId()), projectId,
            task.collectionScope());
        return new Id(Long.toString(instance));
    }

    public Page<Instance> instances(Principal principal, InstanceQuery query) {
        principal.require(INSTANCE_LIST);
        settleStale(principal);
        int page = Math.max(1, query.page());
        int size = Math.min(100, Math.max(1, query.size()));
        MapSqlParameterSource args = args(principal).addValue("limit", size).addValue("offset", (page - 1) * size);
        StringBuilder where = new StringBuilder(" WHERE i.tenant_id=:tenant");
        if (query.taskId() != null && !query.taskId().isBlank()) {
            where.append(" AND i.task_id=:task");
            args.addValue("task", parseId(query.taskId()));
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM mc_task_instance i" + where, args, Long.class);
        List<Instance> rows = jdbc.query("SELECT i.id, i.task_id, t.name AS task_name, i.collection_scope, "
            + "i.trigger_by, i.project_id, i.total_count, i.success_count, i.fail_count, i.fail_cause, "
            + "i.add_count, i.del_count, i.update_count, i.start_time, i.end_time, i.duration, i.status "
            + "FROM mc_task_instance i JOIN mc_task t ON t.tenant_id=i.tenant_id AND t.id=i.task_id " + where
            + " ORDER BY i.start_time DESC, i.id DESC LIMIT :limit OFFSET :offset", args, INSTANCE);
        return new Page<>(rows, total == null ? 0 : total);
    }

    public List<InstanceLog> logs(Principal principal, long instanceId) {
        principal.require(LOG_VIEW);
        Long count = jdbc.queryForObject("SELECT count(*) FROM mc_task_instance WHERE tenant_id=:tenant AND id=:id",
            args(principal).addValue("id", instanceId), Long.class);
        if (count == null || count == 0) throw notFound();
        return jdbc.query("SELECT id, task_instance_id, time, log_content FROM mc_task_instance_log "
            + "WHERE tenant_id=:tenant AND task_instance_id=:instance ORDER BY id", args(principal)
            .addValue("instance", instanceId),
            (rs, row) -> new InstanceLog(rs.getString("id"), rs.getString("task_instance_id"),
                of(rs, "time"), rs.getString("log_content")));
    }

    /** The datasources the caller may discover in the project; the task form's source picker. */
    public List<DatasourceService.Discoverable> discoverables(Principal principal, long projectId) {
        principal.require(LIST);
        return datasources.discoverable(principal, projectId);
    }

    /** Slice 4 uses this to read the scope rows of a task inside its compare walk. */
    List<TaskScope> scopesOf(long tenantId, long taskId) {
        return jdbc.query("SELECT id, db_name, schema_name FROM mc_task_scope WHERE tenant_id=:tenant "
            + "AND task_id=:task AND del_flag='0' ORDER BY id",
            new MapSqlParameterSource("tenant", tenantId).addValue("task", taskId),
            (rs, row) -> new TaskScope(rs.getLong("id"), rs.getString("db_name"), rs.getString("schema_name")));
    }

    /** A running row older than this process is leftovers of a restart; the next look settles it. */
    private void settleStale(Principal principal) {
        jdbc.update("UPDATE mc_task_instance SET status='3', end_time=CURRENT_TIMESTAMP, "
            + "duration=GREATEST(0, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - start_time))::bigint), "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND status='1' AND start_time < :started",
            args(principal).addValue("started", java.sql.Timestamp.from(runner.startedAt())));
    }

    private Task task(Principal principal, long id) {
        try {
            return jdbc.queryForObject("SELECT id, name, datasource_id, db_type, leader, collection_scope, "
                + "description, remark, create_by, create_time, update_by, update_time FROM mc_task "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", args(principal).addValue("id", id), TASK);
        } catch (org.springframework.dao.EmptyResultDataAccessException ex) {
            throw notFound();
        }
    }

    private DatasourceService.Discoverable discoverable(Principal principal, long projectId, long datasourceId) {
        for (DatasourceService.Discoverable source : datasources.discoverable(principal, projectId)) {
            if (source.id() == datasourceId) return source;
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "数据源不存在或无权访问");
    }

    private void insertScopes(Principal principal, long id, TaskInput input) {
        if (!"1".equals(input.collectionScope())) return;
        for (ScopeInput scope : input.scopes()) {
            jdbc.update("INSERT INTO mc_task_scope (tenant_id,task_id,db_name,schema_name,create_by,creator_id,"
                + "update_by,updater_id) VALUES (:tenant,:task,:db,:schema,:actor,:user,:actor,:user)",
                args(principal).addValue("task", id).addValue("db", scope.dbName())
                    .addValue("schema", MetadataSupport.blankToNull(scope.schemaName())));
        }
    }

    private static void validate(TaskInput input) {
        boolean scopesValid = !"1".equals(input.collectionScope()) || (input.scopes() != null
            && !input.scopes().isEmpty() && input.scopes().size() <= 100
            && input.scopes().stream().allMatch(scope -> scope != null && scope.dbName() != null
                && !scope.dbName().isBlank() && scope.dbName().length() <= 64
                && (scope.schemaName() == null || scope.schemaName().length() <= 64)));
        if (input == null || input.name() == null || input.name().isBlank() || input.name().trim().length() > 128
            || input.datasourceId() == null || input.collectionScope() == null
            || !List.of("1", "2").contains(input.collectionScope()) || !scopesValid
            || (input.description() != null && input.description().length() > 512)
            || (input.remark() != null && input.remark().length() > 512)) {
            throw bad("表单字段无效，请检查后重试");
        }
    }
}
