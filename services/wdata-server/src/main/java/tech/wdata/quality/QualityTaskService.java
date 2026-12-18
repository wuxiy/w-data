package tech.wdata.quality;

import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.asset.AssetService;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.PgDatasourceConnector.TableInfo;
import tech.wdata.quality.QualityModels.EvaluateInput;
import tech.wdata.quality.QualityModels.EvaluateRow;
import tech.wdata.quality.QualityModels.Id;
import tech.wdata.quality.QualityModels.ObjectInput;
import tech.wdata.quality.QualityModels.ObjectRow;
import tech.wdata.quality.QualityModels.Page;
import tech.wdata.quality.QualityModels.Task;
import tech.wdata.quality.QualityModels.TaskDetail;
import tech.wdata.quality.QualityModels.TaskInput;
import tech.wdata.quality.QualityModels.TaskQuery;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

import static tech.wdata.quality.QualitySupport.args;
import static tech.wdata.quality.QualitySupport.bad;
import static tech.wdata.quality.QualitySupport.escapeLike;
import static tech.wdata.quality.QualitySupport.notFound;
import static tech.wdata.quality.QualitySupport.parseId;

/**
 * Quality tasks (menu 2565): a task names its inspection objects (tables the caller can discover
 * in the current project) and its evaluation rules, saved as a whole. Discovery runs through the
 * datasource domain before the write, so a refused object or column fails the save untouched.
 */
@Service
public class QualityTaskService {
    private static final String INDEX = "da:qualityTask:index";
    private static final String ADD = "da:qualityTask:add";
    private static final String EDIT = "da:qualityTask:edit";
    private static final String INFO = "da:qualityTask:info";
    private static final int MAX_OBJECTS = 100;
    private static final int MAX_EVALUATES = 200;
    private static final RowMapper<Task> TASK = (rs, row) -> new Task(rs.getString("id"), rs.getString("task_name"),
        rs.getString("cat_code"), rs.getString("contact_id"), rs.getString("description"), rs.getString("asset_flag"),
        rs.getString("asset_id"), rs.getString("create_by"), QualitySupport.of(rs, "create_time"),
        rs.getString("update_by"), QualitySupport.of(rs, "update_time"));
    private static final RowMapper<ObjectRow> OBJECT = (rs, row) -> new ObjectRow(rs.getString("id"),
        rs.getString("name"), rs.getString("datasource_id"), rs.getString("table_name"));
    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final IdentityClient identity;
    private final DatasourceService datasources;
    private final AssetService assets;
    private final ObjectMapper json;

    public QualityTaskService(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions, IdentityClient identity,
        DatasourceService datasources, AssetService assets, ObjectMapper json) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.identity = identity;
        this.datasources = datasources;
        this.assets = assets;
        this.json = json;
    }

    public Page<Task> list(Principal principal, TaskQuery query) {
        principal.require(INDEX);
        int page = Math.max(1, query.page());
        int size = Math.min(100, Math.max(1, query.size()));
        MapSqlParameterSource args = args(principal).addValue("limit", size).addValue("offset", (page - 1) * size);
        StringBuilder where = new StringBuilder(" WHERE t.tenant_id=:tenant AND t.del_flag='0'");
        if (query.name() != null && !query.name().isBlank()) {
            where.append(" AND t.task_name ILIKE :name ESCAPE '\\'");
            args.addValue("name", "%" + escapeLike(query.name().trim()) + "%");
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM dpp_quality_task t" + where, args, Long.class);
        List<Task> rows = jdbc.query("SELECT t.id, t.task_name, t.cat_code, t.contact_id, t.description, t.asset_flag, "
            + "t.asset_id, t.create_by, t.create_time, t.update_by, t.update_time FROM dpp_quality_task t" + where
            + " ORDER BY t.create_time DESC, t.id DESC LIMIT :limit OFFSET :offset", args, TASK);
        return new Page<>(rows, total == null ? 0 : total);
    }

    public TaskDetail detail(Principal principal, long id) {
        principal.require(INFO);
        Task task = task(principal, id);
        List<ObjectRow> objects = objects(principal, id);
        Map<String, String> objectNames = new HashMap<>();
        for (ObjectRow object : objects) objectNames.put(object.id(), object.name());
        List<EvaluateRow> evaluates = jdbc.query("SELECT e.id, e.obj_id, e.name, e.rule_code, e.rule_name, e.rule_type, "
            + "e.eva_column::text AS eva_column, e.rule::text AS rule, e.where_clause, e.rule_description "
            + "FROM dpp_quality_task_evaluate e WHERE e.tenant_id=:tenant AND e.task_id=:task "
            + "ORDER BY e.sort_order, e.id", args(principal).addValue("task", id),
            (rs, row) -> new EvaluateRow(rs.getString("id"), rs.getString("obj_id"),
                objectNames.get(rs.getString("obj_id")), rs.getString("name"), rs.getString("rule_code"),
                rs.getString("rule_name"), rs.getString("rule_type"), readList(rs.getString("eva_column")),
                readMap(rs.getString("rule")), rs.getString("where_clause"), rs.getString("rule_description")));
        return new TaskDetail(task, objects, evaluates);
    }

    public Id create(Principal principal, TaskInput input) {
        principal.require(ADD);
        Prepared prepared = prepare(principal, input);
        Long id = transactions.execute(status -> {
            long taskId = insertTask(principal, prepared);
            writeChildren(principal, taskId, prepared);
            return taskId;
        });
        return new Id(Long.toString(id));
    }

    public void update(Principal principal, long id, TaskInput input) {
        principal.require(EDIT);
        task(principal, id);
        Prepared prepared = prepare(principal, input);
        transactions.executeWithoutResult(status -> {
            jdbc.update("UPDATE dpp_quality_task SET task_name=:name, cat_code=:catCode, contact_id=:contact, "
                + "description=:description, asset_flag=:assetFlag, asset_id=:assetId, update_by=:actor, "
                + "updater_id=:user, update_time=CURRENT_TIMESTAMP, version_no=version_no+1 "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", args(principal).addValue("id", id)
                .addValue("name", prepared.taskName()).addValue("catCode", prepared.catCode())
                .addValue("contact", prepared.contactId()).addValue("description", prepared.description())
                .addValue("assetFlag", prepared.assetId() == null ? "0" : "1").addValue("assetId", prepared.assetId()));
            // Evaluations reference objects, so they go first; both are replaced as a whole.
            jdbc.update("DELETE FROM dpp_quality_task_evaluate WHERE tenant_id=:tenant AND task_id=:id",
                args(principal).addValue("id", id));
            jdbc.update("DELETE FROM dpp_quality_task_obj WHERE tenant_id=:tenant AND task_id=:id",
                args(principal).addValue("id", id));
            writeChildren(principal, id, prepared);
        });
    }

    /** The datasources the caller may discover in the project; the wizard's object step. */
    public List<DatasourceService.Discoverable> discoverables(Principal principal, long projectId) {
        principal.require(INDEX);
        return datasources.discoverable(principal, projectId);
    }

    /** The column names the caller may discover for one table; the wizard's rule step. */
    public List<String> columns(Principal principal, long projectId, long datasourceId, String table) {
        principal.require(INDEX);
        String schema = registeredSchema(principal, projectId, datasourceId);
        List<String> names = new ArrayList<>();
        for (tech.wdata.datasource.PgDatasourceConnector.ColumnInfo column
            : datasources.columns(principal, projectId, datasourceId, schema, table)) {
            names.add(column.name());
        }
        return names;
    }

    private long insertTask(Principal principal, Prepared prepared) {
        return jdbc.queryForObject("INSERT INTO dpp_quality_task (tenant_id, task_name, cat_code, contact_id, "
            + "description, asset_flag, asset_id, create_by, creator_id, update_by, updater_id) VALUES (:tenant, "
            + ":name, :catCode, :contact::bigint, :description, :assetFlag, :assetId::bigint, :actor, :user, :actor, "
            + ":user) RETURNING id", args(principal).addValue("name", prepared.taskName())
            .addValue("catCode", prepared.catCode()).addValue("contact", prepared.contactId())
            .addValue("description", prepared.description())
            .addValue("assetFlag", prepared.assetId() == null ? "0" : "1").addValue("assetId", prepared.assetId()),
            Long.class);
    }

    private void writeChildren(Principal principal, long taskId, Prepared prepared) {
        Map<String, Long> objectIds = new HashMap<>();
        int order = 1;
        for (ObjectInput object : prepared.objects()) {
            long objectId = jdbc.queryForObject("INSERT INTO dpp_quality_task_obj (tenant_id, task_id, name, "
                + "datasource_id, table_name, sort_order, create_by, creator_id, update_by, updater_id) VALUES "
                + "(:tenant, :task, :name, :datasource::bigint, :table, :order, :actor, :user, :actor, :user) "
                + "RETURNING id", args(principal).addValue("task", taskId).addValue("name", object.name())
                .addValue("datasource", parseId(object.datasourceId())).addValue("table", object.tableName())
                .addValue("order", order++), Long.class);
            objectIds.put(object.name(), objectId);
        }
        order = 1;
        for (EvaluateInput evaluate : prepared.evaluates()) {
            jdbc.update("INSERT INTO dpp_quality_task_evaluate (tenant_id, task_id, obj_id, name, rule_code, rule_name, "
                + "rule_type, eva_column, rule, where_clause, rule_description, sort_order, create_by, creator_id, "
                + "update_by, updater_id) VALUES (:tenant, :task, :object::bigint, :name, :ruleCode, :ruleName, "
                + ":ruleType, :columns::jsonb, :rule::jsonb, :whereClause, :ruleDescription, :order, :actor, :user, "
                + ":actor, :user)", args(principal).addValue("task", taskId)
                .addValue("object", objectIds.get(evaluate.objectName())).addValue("name", evaluate.name())
                .addValue("ruleCode", evaluate.ruleCode()).addValue("ruleName", evaluate.ruleName())
                .addValue("ruleType", evaluate.ruleType()).addValue("columns", write(evaluate.columns()))
                .addValue("rule", write(evaluate.rule())).addValue("whereClause", blankToNull(evaluate.whereClause()))
                .addValue("ruleDescription", evaluate.ruleDescription()).addValue("order", order++));
        }
    }

    /** Everything the write needs, with every refusal decided before the transaction opens. */
    private record Prepared(String taskName, String catCode, Long contactId, String description, Long assetId,
        List<ObjectInput> objects, List<EvaluateInput> evaluates) {}

    /** Where discovery found an object's table: the datasource, its registered schema and the table. */
    private record DiscoveredTable(long datasourceId, String schema, String table) {}

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private Prepared prepare(Principal principal, TaskInput input) {
        if (input == null || input.taskName() == null || input.taskName().isBlank()
            || input.taskName().trim().length() > 256 || input.catCode() == null || input.catCode().isBlank()
            || input.catCode().length() > 128 || (input.description() != null && input.description().length() > 512)
            || input.projectId() == null || input.projectId().isBlank()) {
            throw bad("表单字段无效，请检查后重试");
        }
        long projectId = parseId(input.projectId());
        Long contactId = null;
        if (input.contactId() != null && !input.contactId().isBlank()) {
            contactId = parseId(input.contactId());
            identity.getUser(principal, contactId);
        }
        if (input.assetId() != null && !assets.exists(principal.tenantId(), input.assetId())) {
            throw bad("关联的资产不存在");
        }
        if (input.objects() == null || input.objects().isEmpty() || input.objects().size() > MAX_OBJECTS
            || (input.evaluates() != null && input.evaluates().size() > MAX_EVALUATES)) {
            throw bad("请至少添加一个稽查对象");
        }
        Set<String> objectNames = new HashSet<>();
        Map<String, DiscoveredTable> tablesOf = new HashMap<>();
        List<DatasourceService.Discoverable> sources = datasources.discoverable(principal, projectId);
        for (ObjectInput object : input.objects()) {
            if (object == null || object.name() == null || object.name().isBlank() || object.name().length() > 128
                || !objectNames.add(object.name()) || object.tableName() == null || object.tableName().isBlank()
                || object.tableName().length() > 63) {
                throw bad("稽查对象无效");
            }
            long datasourceId = parseId(object.datasourceId());
            if (sources.stream().noneMatch(source -> source.id() == datasourceId)) throw notFound();
            String schema = registeredSchema(principal, projectId, datasourceId);
            Set<String> tables = new HashSet<>();
            for (TableInfo table : datasources.tables(principal, projectId, datasourceId, schema)) {
                tables.add(table.name());
            }
            if (!tables.contains(object.tableName())) throw bad("稽查对象指定的表不存在或不可发现");
            tablesOf.put(object.name(), new DiscoveredTable(datasourceId, schema, object.tableName()));
        }
        List<EvaluateInput> evaluates = input.evaluates() == null ? List.of() : input.evaluates();
        for (EvaluateInput evaluate : evaluates) {
            if (evaluate == null || !objectNames.contains(evaluate.objectName()) || evaluate.name() == null
                || evaluate.name().isBlank() || evaluate.name().length() > 256 || evaluate.ruleCode() == null
                || evaluate.ruleCode().isBlank() || evaluate.ruleCode().length() > 32 || evaluate.ruleName() == null
                || evaluate.ruleName().isBlank() || evaluate.ruleName().length() > 128
                || (evaluate.ruleDescription() != null && evaluate.ruleDescription().length() > 512)
                || !QualityRules.supported(evaluate.ruleType()) || evaluate.rule() == null || evaluate.columns() == null
                || evaluate.columns().isEmpty()) {
                throw bad("评测规则无效");
            }
            if (evaluate.whereClause() != null && !evaluate.whereClause().isBlank()) {
                datasources.requireFilterFragment(evaluate.whereClause().strip());
            }
            DiscoveredTable table = tablesOf.get(evaluate.objectName());
            Set<String> known = new HashSet<>();
            for (tech.wdata.datasource.PgDatasourceConnector.ColumnInfo column : datasources.columns(principal,
                projectId, table.datasourceId(), table.schema(), table.table())) {
                known.add(column.name());
            }
            if (!known.containsAll(evaluate.columns())) throw bad("评测规则指定的字段不存在或不可发现");
            // The form is checked against the confirmed columns: a group or time-order rule names its columns again.
            QualityRules.validate(evaluate.ruleType(), evaluate.columns(), evaluate.rule());
        }
        return new Prepared(input.taskName().trim(), input.catCode().trim(), contactId, input.description(),
            input.assetId(), input.objects(), evaluates);
    }

    /** Discovery exposes exactly the datasource's registered schema; anything else is out of reach. */
    private String registeredSchema(Principal principal, long projectId, long datasourceId) {
        List<String> schemas = datasources.schemas(principal, projectId, datasourceId);
        if (schemas.size() != 1) throw notFound();
        return schemas.get(0);
    }

    private Task task(Principal principal, long id) {
        try {
            return jdbc.queryForObject("SELECT id, task_name, cat_code, contact_id, description, asset_flag, asset_id, "
                + "create_by, create_time, update_by, update_time FROM dpp_quality_task "
                + "WHERE tenant_id=:tenant AND id=:id AND del_flag='0'", args(principal).addValue("id", id), TASK);
        } catch (EmptyResultDataAccessException ex) {
            throw notFound();
        }
    }

    private List<ObjectRow> objects(Principal principal, long taskId) {
        return jdbc.query("SELECT id, name, datasource_id, table_name FROM dpp_quality_task_obj "
            + "WHERE tenant_id=:tenant AND task_id=:task ORDER BY sort_order, id",
            args(principal).addValue("task", taskId), OBJECT);
    }

    private String write(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JacksonException ex) {
            throw bad("表单字段无效，请检查后重试");
        }
    }

    private List<String> readList(String text) {
        try {
            return json.readValue(text, new TypeReference<List<String>>() {});
        } catch (JacksonException ex) {
            throw new IllegalStateException("stored rule columns are not a JSON array", ex);
        }
    }

    private Map<String, Object> readMap(String text) {
        try {
            return json.readValue(text, new TypeReference<Map<String, Object>>() {});
        } catch (JacksonException ex) {
            throw new IllegalStateException("stored rule is not a JSON object", ex);
        }
    }
}
