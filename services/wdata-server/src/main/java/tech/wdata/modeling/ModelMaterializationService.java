package tech.wdata.modeling;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DatasourceService.CreateTableResult;
import tech.wdata.datasource.DatasourceService.Discoverable;
import tech.wdata.datasource.DatasourceService.TableShape;
import tech.wdata.datasource.DorisDatasourceConnector.Outcome;
import tech.wdata.modeling.ModelingModels.Materialization;
import tech.wdata.modeling.ModelingModels.MaterializationInput;
import tech.wdata.modeling.ModelingModels.MaterializationPreview;
import tech.wdata.modeling.ModelingModels.ModelColumn;
import tech.wdata.modeling.ModelingModels.Page;
import tech.wdata.modeling.ModelingModels.ProjectInput;
import tech.wdata.security.IdentityClient.Principal;

/**
 * Carries a logical model into a Doris datasource as one table (qData's 发布模型, M6-WI26). The statement
 * is generated from the model's columns and nothing else; the datasource domain decides, inside the
 * project named by the request, whether the caller may discover the datasource and run it.
 *
 * Status values are qData's five: not created, creating, succeeded, failed, already exists. The record is
 * marked "creating" and committed before the statement leaves, so an attempt that ends without an answer
 * (timeout, lost connection, lost process) stays there until a read-only recheck settles it. Only
 * "succeeded" publishes the model; "already exists" never does. A retry is refused while creating.
 */
@Service
public class ModelMaterializationService {
    static final String NOT_FOUND = "物化记录不存在或无权访问";
    static final String NOT_CREATED = "1";
    static final String CREATING = "2";
    static final String SUCCEEDED = "3";
    static final String FAILED = "4";
    static final String EXISTS = "5";
    private static final String NOT_MODEL = "模型不存在或无权访问";
    private static final String TARGET_TAKEN = "这个数据源上已经有该模型的物化记录";
    private static final String RETRY_REFUSED = "只有未创建或失败的记录可以重试；创建中的记录请先核对";
    private static final String RECHECK_REFUSED = "只有创建中的记录需要核对";
    private static final String NOT_DORIS = "所选数据源不在当前项目的可用范围内，或不是 Doris 数据源";
    private static final String PENDING = "结果待核对：建表语句可能已经执行，请先核对，不要重复执行";
    private static final String SELECT = "SELECT id, model_id, model_name, model_alias, datasource_id, "
        + "datasource_name, datasource_database, status, message, sql_command, create_by, create_time, "
        + "update_by, update_time FROM dp_model_materialized WHERE tenant_id=:tenant AND del_flag='0'";
    private static final RowMapper<Materialization> MAPPER = ModelMaterializationService::read;

    private final NamedParameterJdbcTemplate jdbc;
    private final DatasourceService datasources;
    private final TransactionTemplate transactions;

    public ModelMaterializationService(NamedParameterJdbcTemplate jdbc, DatasourceService datasources,
        TransactionTemplate transactions) {
        this.jdbc = jdbc;
        this.datasources = datasources;
        this.transactions = transactions;
    }

    public Page<Materialization> list(Principal principal, int page, int size) {
        principal.require("dp:releaseModel:list");
        if (page < 1 || size < 1 || size > 100 || (long) page * size > 1_000_000L) {
            throw ModelingSupport.bad("分页条件无效");
        }
        Long total = jdbc.queryForObject("SELECT count(*) FROM dp_model_materialized WHERE tenant_id=:tenant "
            + "AND del_flag='0'", ModelingSupport.args(principal), Long.class);
        List<Materialization> rows = jdbc.query(SELECT + " ORDER BY update_time DESC, id DESC LIMIT :limit OFFSET :offset",
            ModelingSupport.args(principal).addValue("limit", size).addValue("offset", (long) (page - 1) * size),
            MAPPER);
        return new Page<>(rows, total == null ? 0 : total);
    }

    public Materialization get(Principal principal, long id) {
        principal.require("dp:releaseModel:list");
        return find(principal, id);
    }

    /** The Doris datasources the caller may use in the project, for the dialog's select. */
    public List<Discoverable> discoverable(Principal principal, long projectId) {
        principal.require("dp:model:edit");
        return datasources.discoverable(principal, projectId).stream()
            .filter(item -> "Doris".equals(item.type())).toList();
    }

    /** The statement that would run and whether its table is already there; nothing is executed. */
    public MaterializationPreview preview(Principal principal, MaterializationInput input) {
        Plan plan = plan(principal, input);
        TableShape shape = datasources.tableShape(principal, input.projectId(), plan.datasource().id(),
            plan.model().modelName());
        return new MaterializationPreview(plan.datasource().database(), plan.model().modelName(), plan.ddl(),
            shape.present());
    }

    /** Not one transaction on purpose: the record is inserted, then the attempt runs outside any transaction. */
    public long create(Principal principal, MaterializationInput input) {
        Plan plan = plan(principal, input);
        MapSqlParameterSource values = ModelingSupport.args(principal)
            .addValue("model", ModelingSupport.parseId(plan.model().id())).addValue("name", plan.model().modelName())
            .addValue("alias", plan.model().modelComment()).addValue("datasource", plan.datasource().id())
            .addValue("datasourceName", plan.datasource().name())
            .addValue("database", plan.datasource().database()).addValue("sql", plan.ddl());
        Long id;
        try {
            id = transactions.execute(status -> jdbc.queryForObject("INSERT INTO dp_model_materialized (tenant_id,"
                + "model_id,model_name,model_alias,datasource_id,datasource_name,datasource_database,status,"
                + "message,sql_command,create_by,creator_id,update_by,updater_id) VALUES (:tenant,:model,:name,"
                + ":alias,:datasource,:datasourceName,:database,'1',NULL,:sql,:actor,:user,:actor,:user) "
                + "RETURNING id", values, Long.class));
        } catch (DataIntegrityViolationException ex) {
            throw ModelingSupport.conflict(TARGET_TAKEN);
        }
        if (id == null) throw new IllegalStateException("Materialization insert returned no id");
        run(principal, id, plan, input.projectId());
        return id;
    }

    /** Runs the attempt again for a record that is not creating; the statement is derived anew from the model. */
    public Materialization retry(Principal principal, long id, ProjectInput input) {
        principal.require("dp:model:edit");
        Record record = requireRecord(principal, id);
        if (!Set.of(NOT_CREATED, FAILED).contains(record.status())) throw ModelingSupport.conflict(RETRY_REFUSED);
        Plan plan = plan(principal, new MaterializationInput(Long.toString(record.modelId()),
            Long.toString(record.datasourceId()), input.projectId()));
        run(principal, id, plan, input.projectId());
        return find(principal, id);
    }

    /**
     * Settles a record that stayed "creating": reads the table and only reads it. Absent goes back to not
     * created, present and matching is a success, present and different is a failure.
     */
    public Materialization recheck(Principal principal, long id, ProjectInput input) {
        principal.require("dp:model:edit");
        Record record = requireRecord(principal, id);
        if (!CREATING.equals(record.status())) throw ModelingSupport.conflict(RECHECK_REFUSED);
        Plan plan = plan(principal, new MaterializationInput(Long.toString(record.modelId()),
            Long.toString(record.datasourceId()), input.projectId()));
        TableShape shape = datasources.tableShape(principal, input.projectId(), record.datasourceId(),
            record.modelName());
        if (!shape.present()) {
            settle(principal, id, CREATING, NOT_CREATED, "核对结果：目标表不存在，可以重试", false);
        } else {
            String difference = verify(shape, plan.expected());
            if (difference.isEmpty()) {
                settle(principal, id, CREATING, SUCCEEDED, "核对结果：目标表存在，列核对一致", true);
            } else {
                settle(principal, id, CREATING, FAILED, "核对结果：目标表存在，但列核对不一致：" + difference, false);
            }
        }
        return find(principal, id);
    }

    private void run(Principal principal, long id, Plan plan, long projectId) {
        long datasource = plan.datasource().id();
        String table = plan.model().modelName();
        // Claim the attempt: only a record that is not creating may start, so a statement is never sent twice.
        Boolean claimed = transactions.execute(status -> jdbc.update("UPDATE dp_model_materialized SET "
            + "status='2', message='准备执行', sql_command=:sql, datasource_database=:database, "
            + "update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant "
            + "AND id=:id AND status IN ('1','4') AND del_flag='0'",
            ModelingSupport.args(principal).addValue("id", id).addValue("sql", plan.ddl())
                .addValue("database", plan.datasource().database())) == 1);
        if (!Boolean.TRUE.equals(claimed)) throw ModelingSupport.conflict(RETRY_REFUSED);
        try {
            if (datasources.tableShape(principal, projectId, datasource, table).present()) {
                settle(principal, id, CREATING, EXISTS, "目标表已存在，未执行建表语句", false);
                return;
            }
        } catch (ResponseStatusException ex) {
            // Refused before anything was sent.
            settle(principal, id, CREATING, FAILED, "未执行：" + reason(ex), false);
            return;
        }
        CreateTableResult result;
        try {
            result = datasources.createTable(principal, projectId, datasource, plan.ddl());
        } catch (RuntimeException ex) {
            // The statement may already have left; nothing here may be recorded as a failure.
            settle(principal, id, CREATING, CREATING, PENDING + suffix(ex), false);
            return;
        }
        if (result.outcome() == Outcome.DONE) {
            TableShape after;
            try {
                after = datasources.tableShape(principal, projectId, datasource, table);
            } catch (RuntimeException ex) {
                settle(principal, id, CREATING, CREATING, PENDING + "（已执行，但列核对未完成）", false);
                return;
            }
            String difference = verify(after, plan.expected());
            if (after.present() && difference.isEmpty()) {
                settle(principal, id, CREATING, SUCCEEDED, "建表语句已执行，列核对一致", true);
            } else {
                settle(principal, id, CREATING, FAILED, "建表语句已执行，但列核对不一致：" + difference, false);
            }
        } else if (result.outcome() == Outcome.REFUSED) {
            settle(principal, id, CREATING, FAILED, result.reason(), false);
        } else {
            settle(principal, id, CREATING, CREATING, PENDING + "（" + result.reason() + "）", false);
        }
    }

    private static String suffix(RuntimeException ex) {
        return ex instanceof ResponseStatusException refused && reason(refused) != null ? "（" + reason(refused) + "）" : "";
    }

    private static String reason(ResponseStatusException ex) {
        return ex.getReason() == null ? "请求被拒绝" : ex.getReason();
    }

    /** Moves a creating record to its settled status and, on success, publishes the model. */
    private void settle(Principal principal, long id, String from, String to, String message, boolean publish) {
        transactions.executeWithoutResult(status -> {
            int updated = jdbc.update("UPDATE dp_model_materialized SET status=:to, message=:message, "
                + "update_by=:actor, updater_id=:user, update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant "
                + "AND id=:id AND status=:from AND del_flag='0'",
                ModelingSupport.args(principal).addValue("id", id).addValue("from", from).addValue("to", to)
                    .addValue("message", message));
            if (updated != 1) throw ModelingSupport.notFound(NOT_FOUND);
            if (publish) {
                jdbc.update("UPDATE dp_model SET status='1', datasource_id=(SELECT datasource_id "
                    + "FROM dp_model_materialized WHERE tenant_id=:tenant AND id=:id), update_by=:actor, "
                    + "updater_id=:user, update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant "
                    + "AND id=(SELECT model_id FROM dp_model_materialized WHERE tenant_id=:tenant AND id=:id) "
                    + "AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id));
            }
        });
    }

    /** Empty when the table carries exactly the expected columns with the expected types. */
    static String verify(TableShape shape, Map<String, String> expected) {
        Map<String, String> actual = new LinkedHashMap<>();
        for (DatasourceService.ColumnShape column : shape.columns()) actual.put(column.name(), normalize(column.type()));
        List<String> missing = expected.keySet().stream().filter(name -> !actual.containsKey(name)).toList();
        List<String> extra = actual.keySet().stream().filter(name -> !expected.containsKey(name)).toList();
        List<String> different = expected.entrySet().stream()
            .filter(entry -> actual.containsKey(entry.getKey()) && !actual.get(entry.getKey()).equals(entry.getValue()))
            .map(Map.Entry::getKey).toList();
        if (missing.isEmpty() && extra.isEmpty() && different.isEmpty()) return "";
        List<String> parts = new ArrayList<>();
        if (!missing.isEmpty()) parts.add("缺少 " + String.join("、", missing));
        if (!extra.isEmpty()) parts.add("多出 " + String.join("、", extra));
        if (!different.isEmpty()) parts.add("类型不同 " + String.join("、", different));
        return String.join("；", parts);
    }

    /** Compared without case and spacing; Doris's DECIMALV3 is the DECIMAL the statement asked for. */
    static String normalize(String type) {
        return type == null ? "" : type.toLowerCase(Locale.ROOT).replace(" ", "").replace("decimalv3", "decimal");
    }

    private record Plan(Discoverable datasource, ModelHead model, String ddl, Map<String, String> expected) {}

    private record ModelHead(String id, String modelName, String modelComment) {}

    private record Record(long modelId, long datasourceId, String modelName, String status) {}

    /** Everything an attempt needs, all validated: the model with its columns, the datasource, the statement. */
    private Plan plan(Principal principal, MaterializationInput input) {
        principal.require("dp:model:edit");
        ModelHead model = requireModel(principal, ModelingSupport.parseId(input.modelId()));
        long datasourceId = ModelingSupport.parseId(input.datasourceId());
        Discoverable datasource = datasources.discoverable(principal, input.projectId()).stream()
            .filter(item -> item.id() == datasourceId && "Doris".equals(item.type()))
            .findFirst().orElseThrow(() -> ModelingSupport.bad(NOT_DORIS));
        List<ModelColumn> columns = ModelColumnService.activeColumns(jdbc, principal,
            ModelingSupport.parseId(model.id()));
        String ddl = Ddl.generate(datasource.database(), model.modelName(), columns);
        Map<String, String> expected = new LinkedHashMap<>();
        for (ModelColumn column : Ddl.ordered(columns)) {
            expected.put(column.engName(), normalize(Ddl.dorisType(column)));
        }
        return new Plan(datasource, model, ddl, expected);
    }

    private ModelHead requireModel(Principal principal, long id) {
        try {
            return jdbc.queryForObject("SELECT id, model_name, model_comment FROM dp_model WHERE tenant_id=:tenant "
                + "AND id=:id AND del_flag='0'", ModelingSupport.args(principal).addValue("id", id),
                (rs, row) -> new ModelHead(Long.toString(rs.getLong("id")), rs.getString("model_name"),
                    rs.getString("model_comment")));
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.bad(NOT_MODEL);
        }
    }

    private Record requireRecord(Principal principal, long id) {
        try {
            return jdbc.queryForObject("SELECT model_id, datasource_id, model_name, status "
                + "FROM dp_model_materialized WHERE tenant_id=:tenant AND id=:id AND del_flag='0'",
                ModelingSupport.args(principal).addValue("id", id),
                (rs, row) -> new Record(rs.getLong("model_id"), rs.getLong("datasource_id"),
                    rs.getString("model_name"), rs.getString("status")));
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
    }

    private Materialization find(Principal principal, long id) {
        try {
            return jdbc.queryForObject(SELECT + " AND id=:id", ModelingSupport.args(principal).addValue("id", id),
                MAPPER);
        } catch (EmptyResultDataAccessException ex) {
            throw ModelingSupport.notFound(NOT_FOUND);
        }
    }

    private static Materialization read(ResultSet rs, int rowNum) throws SQLException {
        return new Materialization(Long.toString(rs.getLong("id")), Long.toString(rs.getLong("model_id")),
            rs.getString("model_name"), rs.getString("model_alias"), Long.toString(rs.getLong("datasource_id")),
            rs.getString("datasource_name"), rs.getString("datasource_database"), rs.getString("status"),
            rs.getString("message"), rs.getString("sql_command"), rs.getString("create_by"),
            ModelingSupport.instant(rs, "create_time"), rs.getString("update_by"),
            ModelingSupport.instant(rs, "update_time"));
    }
}
