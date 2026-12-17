package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DatasourceService.ColumnShape;
import tech.wdata.datasource.DatasourceService.CreateTableResult;
import tech.wdata.datasource.DatasourceService.Discoverable;
import tech.wdata.datasource.DatasourceService.TableShape;
import tech.wdata.datasource.DorisDatasourceConnector.Outcome;
import tech.wdata.modeling.ModelingModels.Materialization;
import tech.wdata.modeling.ModelingModels.MaterializationInput;
import tech.wdata.modeling.ModelingModels.MaterializationPreview;
import tech.wdata.modeling.ModelingModels.ModelColumnInput;
import tech.wdata.modeling.ModelingModels.ModelInput;
import tech.wdata.modeling.ModelingModels.ProjectInput;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The materialization state machine against PostgreSQL, with the datasource domain as a stand-in: what the
 * domain answers decides where a record settles. The domain's own answers are covered by
 * DatasourceDiscoverPostgresTest and the live Doris tests.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelMaterializationPostgresTest {
    private static final Set<String> PERMS = Set.of("dp:releaseModel:list", "dp:model:query", "dp:model:edit",
        "dp:model:add", "dp:model:modelcolumn:list", "dp:model:modelcolumn:add", "dp:businesscategory:query");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private DatasourceService datasources;
    private ModelMaterializationService service;
    private ModelService models;
    private ModelColumnService columns;
    private Principal owner;
    private long model;
    private long theme;
    private final Discoverable doris = new Discoverable(31L, "分析库", "Doris", "analytics");
    private final Discoverable postgres = new Discoverable(32L, "业务库", "PostgreSQL", "biz");

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-modeling-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        datasources = mock(DatasourceService.class);
        service = new ModelMaterializationService(jdbc, datasources, transactions);
        models = new ModelService(jdbc);
        columns = new ModelColumnService(jdbc);
        owner = principal(11, tenant, PERMS);
        jdbc.update("INSERT INTO dm_category (tenant_id,code,name) VALUES (:tenant,'trade','交易')", args());
        long layer = jdbc.queryForObject("INSERT INTO dm_data_layer (tenant_id,name,eng_name,owner_user_id) "
            + "VALUES (:tenant,'应用层','ads',11) RETURNING id", args(), Long.class);
        theme = jdbc.queryForObject("INSERT INTO dm_theme_domain (tenant_id,code,name,eng_name,owner_user_id,"
            + "data_layer_id) VALUES (:tenant,'A01','销售','sales',11,:layer) RETURNING id",
            args().addValue("layer", layer), Long.class);
        model = models.create(owner, new ModelInput("dwd_order", "订单", "trade", "4", "1", null, null, null,
            null, null, null, null, null, Long.toString(theme)));
        columns.add(owner, model, new ModelColumnInput("order_id", "主键", "BIGINT", 19, null, null, "1", "1", 1,
            null, "1", null));
        columns.add(owner, model, new ModelColumnInput("amount", "金额", "DECIMAL", 10, 2, null, "0", "0", 2,
            null, "1", null));
        when(datasources.discoverable(any(), anyLong())).thenReturn(List.of(doris, postgres));
        simulateDoris();
    }

    /** The tables the simulated Doris holds, with the columns their statements promised. */
    private final java.util.Map<String, List<ColumnShape>> created = new java.util.HashMap<>();

    /**
     * A stand-in for the datasource domain that behaves like the real one: a table is absent until a
     * confirmed statement creates it, and it then carries exactly the columns of that statement.
     */
    private void simulateDoris() {
        doAnswer(call -> {
            String table = call.getArgument(3);
            return created.containsKey(table) ? new TableShape(true, created.get(table)) : absent();
        }).when(datasources).tableShape(any(), anyLong(), anyLong(), anyString());
        doAnswer(call -> {
            created.put(tableOf(call.getArgument(3)), columnsOf(call.getArgument(3)));
            return new CreateTableResult(Outcome.DONE, "建表语句已执行");
        }).when(datasources).createTable(any(), anyLong(), anyLong(), anyString());
    }

    private static final java.util.regex.Pattern TABLE =
        java.util.regex.Pattern.compile("^CREATE TABLE `[^`]+`\\.`([^`]+)`");

    /** The table a statement this service wrote creates. */
    private static String tableOf(String ddl) {
        java.util.regex.Matcher matcher = TABLE.matcher(ddl);
        assertTrue(matcher.find(), ddl);
        return matcher.group(1);
    }

    /** The columns of a statement, by name and type, as Doris would report them. */
    private static List<ColumnShape> columnsOf(String ddl) {
        java.util.regex.Matcher matcher = java.util.regex.Pattern.compile("^  `([^`]+)` ([A-Z]+(?:\\([^)]*\\))?) ",
            java.util.regex.Pattern.MULTILINE).matcher(ddl);
        List<ColumnShape> out = new java.util.ArrayList<>();
        while (matcher.find()) out.add(new ColumnShape(matcher.group(1), matcher.group(2)));
        return out;
    }

    /** What the datasource domain answers when the table is looked up: the first answer, then the next ones. */
    private void shape(TableShape first, TableShape... next) {
        doReturn(first, next).when(datasources).tableShape(any(), anyLong(), anyLong(), anyString());
    }

    private void shapeRefused(ResponseStatusException refusal) {
        doThrow(refusal).when(datasources).tableShape(any(), anyLong(), anyLong(), anyString());
    }

    /** A confirmed statement puts its table into the simulated Doris, as the real one would. */
    private void executes(CreateTableResult result) {
        doAnswer(call -> {
            if (result.outcome() == Outcome.DONE) {
                created.put(tableOf(call.getArgument(3)), columnsOf(call.getArgument(3)));
            }
            return result;
        }).when(datasources).createTable(any(), anyLong(), anyLong(), anyString());
    }

    private void executeRefused(ResponseStatusException refusal) {
        doThrow(refusal).when(datasources).createTable(any(), anyLong(), anyLong(), anyString());
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        for (String table : List.of("dp_model_materialized", "dp_model_column", "dp_model",
                "dm_theme_domain", "dm_data_layer", "dm_category")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    @Test
    void previewShowsTheStatementItsTargetAndWhetherTheTableIsAlreadyThere() {
        MaterializationPreview preview = service.preview(owner, input());
        assertEquals("analytics", preview.database());
        assertEquals("dwd_order", preview.table());
        assertFalse(preview.present());
        assertTrue(preview.ddl().startsWith("CREATE TABLE `analytics`.`dwd_order` ("));
        // The primary key leads; the rest follows in sort order.
        int id = preview.ddl().indexOf("`order_id` BIGINT NOT NULL COMMENT \"主键\"");
        int amount = preview.ddl().indexOf("`amount` DECIMAL(10,2) NULL COMMENT \"金额\"");
        assertTrue(id >= 0 && amount > id, preview.ddl());
        assertTrue(preview.ddl().contains("DUPLICATE KEY(`order_id`)"));
        verify(datasources, never()).createTable(any(), anyLong(), anyLong(), anyString());

        shape(new TableShape(true, List.of(new ColumnShape("order_id", "bigint"))));
        assertTrue(service.preview(owner, input()).present());
        assertEquals(400, status(() -> service.preview(owner,
            new MaterializationInput(Long.toString(model), "999", 7L))));
        assertEquals(400, status(() -> service.preview(owner,
            new MaterializationInput(Long.toString(model), Long.toString(postgres.id()), 7L))));
    }

    @Test
    void aConfirmedStatementWhoseColumnsCheckOutPublishesTheModel() {
        shape(absent(),
            present("order_id:bigint", "amount:decimal(10,2)"));
        long id = service.create(owner, input());
        Materialization settled = service.get(owner, id);
        assertEquals("3", settled.status());
        assertEquals("建表语句已执行，列核对一致", settled.message());
        assertEquals("analytics", settled.datasourceDatabase());
        assertEquals("分析库", settled.datasourceName());
        assertEquals("订单", settled.modelAlias());
        verify(datasources, times(1)).createTable(owner, 7L, doris.id(), settled.sqlCommand());
        Map<String, Object> published = jdbc.queryForMap("SELECT status, datasource_id FROM dp_model "
            + "WHERE tenant_id=:tenant AND id=:id", args().addValue("id", model));
        assertEquals("1", published.get("status"));
        assertEquals(31L, ((Number) published.get("datasource_id")).longValue());
        assertEquals(1, service.list(owner, 1, 10).total());
    }

    @Test
    void anExistingTableIsRecordedAsAlreadyThereAndNeverExecutedOrPublished() {
        shape(present("order_id:bigint", "amount:decimal(10,2)"));
        long id = service.create(owner, input());
        assertEquals("5", service.get(owner, id).status());
        verify(datasources, never()).createTable(any(), anyLong(), anyLong(), anyString());
        assertEquals("0", modelStatus());
        assertNull(modelDatasource());
    }

    @Test
    void refusalsFailUnknownOutcomesStayCreatingAndMismatchedColumnsFail() {
        executes(new CreateTableResult(Outcome.REFUSED, "数据源账号没有执行建表的权限"));
        long refused = service.create(owner, input());
        assertEquals("4", service.get(owner, refused).status());
        assertEquals("数据源账号没有执行建表的权限", service.get(owner, refused).message());
        assertEquals("0", modelStatus());

        // A lost answer keeps the record creating, and no table exists.
        executes(new CreateTableResult(Outcome.UNKNOWN, "执行超时，结果待核对"));
        long unknown = createOther("dwd_refund");
        Materialization pending = service.get(owner, unknown);
        assertEquals("2", pending.status());
        assertTrue(pending.message().startsWith("结果待核对"), pending.message());
        assertFalse(created.containsKey("dwd_refund"));
        // A creating record is never run again by a retry.
        assertEquals(409, status(() -> service.retry(owner, unknown, new ProjectInput(7L))));

        // A confirmed statement whose table carries more than promised is a failure, not a publish.
        shape(absent(), new TableShape(true, List.of(new ColumnShape("id", "BIGINT"),
            new ColumnShape("order_id", "BIGINT"), new ColumnShape("amount", "DECIMAL(10, 2)"),
            new ColumnShape("extra", "INT"))));
        executes(new CreateTableResult(Outcome.DONE, "建表语句已执行"));
        Materialization mismatched = service.get(owner, createOther("dwd_item"));
        assertEquals("4", mismatched.status());
        assertTrue(mismatched.message().contains("多出 extra"), mismatched.message());

        // An exception after the statement left cannot be told from a lost answer.
        shape(absent());
        executeRefused(new ResponseStatusException(HttpStatus.NOT_FOUND, "数据源不存在或无权访问"));
        Materialization lost = service.get(owner, createOther("dwd_lost"));
        assertEquals("2", lost.status());
        assertTrue(lost.message().startsWith("结果待核对"), lost.message());

        // A refusal before anything was sent is a failure, not a pending record.
        shapeRefused(new ResponseStatusException(HttpStatus.FORBIDDEN, "没有操作权限"));
        Materialization notSent = service.get(owner, createOther("dwd_unsent"));
        assertEquals("4", notSent.status());
        assertEquals("未执行：没有操作权限", notSent.message());
        verify(datasources, times(4)).createTable(any(), anyLong(), anyLong(), anyString());
    }

    @Test
    void recheckOnlyReadsAndSettlesACreatingRecord() {
        long id = service.create(owner, input());
        assertEquals("3", service.get(owner, id).status());
        assertEquals(409, status(() -> service.recheck(owner, id, new ProjectInput(7L))));
        assertEquals(409, status(() -> service.retry(owner, id, new ProjectInput(7L))));
        verify(datasources, times(1)).createTable(any(), anyLong(), anyLong(), anyString());

        // The answer was lost and the table never appeared: back to not created, and only then may a
        // retry send again.
        executes(new CreateTableResult(Outcome.UNKNOWN, "连接中断，结果待核对"));
        long pending = createOther("dwd_refund");
        assertEquals("2", service.get(owner, pending).status());
        assertEquals("1", service.recheck(owner, pending, new ProjectInput(7L)).status());
        executes(new CreateTableResult(Outcome.DONE, "建表语句已执行"));
        assertEquals("3", service.retry(owner, pending, new ProjectInput(7L)).status());
        verify(datasources, times(3)).createTable(any(), anyLong(), anyLong(), anyString());

        // The table did appear: a matching one is a success, a different one a failure.
        executes(new CreateTableResult(Outcome.UNKNOWN, "执行超时，结果待核对"));
        long matched = createOther("dwd_item");
        assertEquals("2", service.get(owner, matched).status());
        created.put("dwd_item", columnsOf(service.get(owner, matched).sqlCommand()));
        Materialization settled = service.recheck(owner, matched, new ProjectInput(7L));
        assertEquals("3", settled.status());
        assertTrue(settled.message().startsWith("核对结果：目标表存在，列核对一致"), settled.message());
        long differed = createOther("dwd_lost");
        created.put("dwd_lost", List.of(new ColumnShape("order_id", "VARCHAR(10)")));
        Materialization mismatch = service.recheck(owner, differed, new ProjectInput(7L));
        assertEquals("4", mismatch.status());
        assertTrue(mismatch.message().contains("缺少 id、amount"), mismatch.message());
        assertTrue(mismatch.message().contains("类型不同 order_id"), mismatch.message());

        // A recheck refused by the datasource domain leaves the record creating.
        long stillPending = createOther("dwd_kept");
        assertEquals("2", service.get(owner, stillPending).status());
        shapeRefused(new ResponseStatusException(HttpStatus.NOT_FOUND, "数据源不存在或无权访问"));
        assertEquals(404, status(() -> service.recheck(owner, stillPending, new ProjectInput(7L))));
        assertEquals("2", service.get(owner, stillPending).status());
        verify(datasources, times(6)).createTable(any(), anyLong(), anyLong(), anyString());
    }

    @Test
    void oneValidRecordPerTablePerDatasourceAndPermissionsGateEveryEndpoint() {
        long id = service.create(owner, input());
        assertEquals(409, status(() -> service.create(owner, input())));
        Principal stranger = principal(11, tenant + 1, PERMS);
        assertEquals(404, status(() -> service.get(stranger, id)));
        assertEquals(0, service.list(stranger, 1, 10).total());
        assertEquals(404, status(() -> service.recheck(stranger, id, new ProjectInput(7L))));
        assertEquals(404, status(() -> service.retry(stranger, id, new ProjectInput(7L))));

        Principal reader = principal(11, tenant, Set.of("dp:releaseModel:list"));
        assertEquals("3", service.get(reader, id).status());
        assertEquals(1, service.list(reader, 1, 10).total());
        assertEquals(403, status(() -> service.preview(reader, input())));
        assertEquals(403, status(() -> service.create(reader, input())));
        assertEquals(403, status(() -> service.discoverable(reader, 7L)));
        Principal editor = principal(11, tenant, Set.of("dp:model:edit"));
        assertEquals(1, service.discoverable(editor, 7L).size());
        assertEquals("分析库", service.discoverable(editor, 7L).get(0).name());
        assertEquals(403, status(() -> service.list(editor, 1, 10)));
        assertEquals(400, status(() -> service.list(owner, 0, 10)));
    }

    private long createOther(String name) {
        long other = models.create(owner, new ModelInput(name, name, "trade", "4", "1", null, null, null,
            null, null, null, null, null, Long.toString(theme)));
        columns.add(owner, other, new ModelColumnInput("id", null, "BIGINT", null, null, null, "1", "1", 1,
            null, "1", null));
        columns.add(owner, other, new ModelColumnInput("order_id", null, "BIGINT", null, null, null, "0", "0", 2,
            null, "1", null));
        columns.add(owner, other, new ModelColumnInput("amount", null, "DECIMAL", 10, 2, null, "0", "0", 3,
            null, "1", null));
        long record = service.create(owner, new MaterializationInput(Long.toString(other),
            Long.toString(doris.id()), 7L));
        return record;
    }

    private MaterializationInput input() {
        return new MaterializationInput(Long.toString(model), Long.toString(doris.id()), 7L);
    }

    private static TableShape absent() {
        return new TableShape(false, List.of());
    }

    private static TableShape present(String... columns) {
        return new TableShape(true, java.util.Arrays.stream(columns).map(spec -> {
            String[] parts = spec.split(":", 2);
            return new ColumnShape(parts[0], parts[1]);
        }).toList());
    }

    private String modelStatus() {
        return jdbc.queryForObject("SELECT status FROM dp_model WHERE tenant_id=:tenant AND id=:id",
            args().addValue("id", model), String.class);
    }

    private Object modelDatasource() {
        return jdbc.queryForObject("SELECT datasource_id FROM dp_model WHERE tenant_id=:tenant AND id=:id",
            args().addValue("id", model), Long.class);
    }

    private MapSqlParameterSource args() {
        return new MapSqlParameterSource("tenant", tenant);
    }

    private static Principal principal(long user, long tenant, Set<String> permissions) {
        return new Principal(user, tenant, "test-user", false, permissions, "Bearer test", Long.toString(tenant));
    }

    /** A service call whose result is discarded; void methods cannot feed a {@code Supplier}. */
    private interface Action {
        void run();
    }

    private static int status(Action action) {
        try {
            action.run();
            return 200;
        } catch (ResponseStatusException ex) {
            return ex.getStatusCode().value();
        }
    }
}
