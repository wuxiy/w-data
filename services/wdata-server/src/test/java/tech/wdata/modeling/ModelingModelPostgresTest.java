package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.modeling.ModelingModels.Model;
import tech.wdata.modeling.ModelingModels.ModelColumn;
import tech.wdata.modeling.ModelingModels.ModelColumnInput;
import tech.wdata.modeling.ModelingModels.ModelInput;
import tech.wdata.modeling.ModelingModels.ModelQuery;
import tech.wdata.modeling.ModelingModels.ModelRef;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelingModelPostgresTest {
    private static final Set<String> PERMS = Set.of("dp:model:list", "dp:model:query", "dp:model:add",
        "dp:model:edit", "dp:model:remove", "dp:model:modelcolumn:list", "dp:model:modelcolumn:query",
        "dp:model:modelcolumn:add", "dp:model:modelcolumn:edit", "dp:model:modelcolumn:remove",
        "dp:businesscategory:query", "dp:document:query");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private ModelService models;
    private ModelColumnService columns;
    private Principal owner;
    private long layer;
    private long domain;
    private long business;
    private long theme;
    private long standard;
    private long element;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-modeling-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        models = new ModelService(jdbc);
        columns = new ModelColumnService(jdbc);
        owner = principal(11, tenant, PERMS);
        jdbc.update("INSERT INTO dm_category (tenant_id,code,name) VALUES (:tenant,'trade','交易')", args());
        layer = insert("INSERT INTO dm_data_layer (tenant_id,name,eng_name,owner_user_id) "
            + "VALUES (:tenant,'公共层','dwd',11) RETURNING id");
        domain = insert("INSERT INTO dm_data_domain (tenant_id,name,eng_name,owner_user_id) "
            + "VALUES (:tenant,'订单域','order',11) RETURNING id");
        business = insert("INSERT INTO dm_business_category (tenant_id,code,name,eng_name,owner_user_id) "
            + "VALUES (:tenant,'A01','交易','trade',11) RETURNING id");
        theme = insert("INSERT INTO dm_theme_domain (tenant_id,code,name,eng_name,owner_user_id,data_layer_id) "
            + "VALUES (:tenant,'A02','销售','sales',11,:layer) RETURNING id", "layer", layer);
        standard = insert("INSERT INTO dp_document (tenant_id,code,name,type,status) "
            + "VALUES (:tenant,'GB 1','基础','1','3') RETURNING id");
        element = insert("INSERT INTO dp_data_elem (tenant_id,name,eng_name,cat_code,type) "
            + "VALUES (:tenant,'金额','amount','trade','1') RETURNING id");
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        for (String table : List.of("dp_model_column", "dp_model", "dp_data_elem", "dp_document",
                "dm_theme_domain", "dm_business_category", "dm_data_domain", "dm_data_layer", "dm_category")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    @Test
    void placementFollowsTheTableTypeAndNewReferencesMustBeEnabled() {
        assertEquals(400, status(() -> create(model("dwd_order", "1", null, null, null, null))));
        assertEquals(400, status(() -> create(model("dwd_order", "1", 424242L, domain, business, null))));
        jdbc.update("UPDATE dm_data_domain SET valid_flag='0' WHERE id=:id", new MapSqlParameterSource("id", domain));
        assertEquals(400, status(() -> create(model("dwd_order", "1", layer, domain, business, null))));
        jdbc.update("UPDATE dm_data_domain SET valid_flag='1' WHERE id=:id", new MapSqlParameterSource("id", domain));
        assertEquals(400, status(() -> create(model("app_sales", "4", layer, domain, business, null))));

        long detail = create(withStandard(model("dwd_order", "1", layer, domain, business, null), standard));
        Model placed = models.get(owner, detail);
        assertEquals("0", placed.status());
        assertEquals("1", placed.createType());
        assertEquals("公共层", placed.dataLayerName());
        assertEquals("订单域", placed.dataDomainName());
        assertEquals("交易", placed.businessCategoryName());
        assertEquals("A01", placed.businessCategoryCode());
        assertEquals("交易", placed.categoryName());
        assertNull(placed.themeDomainId());
        assertEquals(Long.toString(standard), placed.documentId());

        long app = create(model("app_sales", "4", null, null, null, theme));
        Model application = models.get(owner, app);
        assertEquals("销售", application.themeDomainName());
        assertEquals("A02", application.themeDomainCode());
        assertNull(application.dataLayerId());
        assertNull(application.businessCategoryId());

        assertEquals(409, status(() -> models.update(owner, detail, model("dwd_order", "4", null, null, null, theme))));

        // An unchanged placement is kept without a lookup; a new reference to a disabled row is refused.
        jdbc.update("UPDATE dm_data_layer SET valid_flag='0' WHERE id=:id", new MapSqlParameterSource("id", layer));
        models.update(owner, detail, model("dwd_order", "1", layer, domain, business, null));
        long other = insert("INSERT INTO dm_data_layer (tenant_id,name,eng_name,owner_user_id) "
            + "VALUES (:tenant,'应用层','ads',11) RETURNING id");
        jdbc.update("UPDATE dm_data_layer SET valid_flag='0' WHERE id=:id", new MapSqlParameterSource("id", other));
        assertEquals(400, status(() -> models.update(owner, detail, model("dwd_order", "1", other, domain, business, null))));
        assertEquals("公共层", models.get(owner, detail).dataLayerName());
    }

    @Test
    void listFiltersByKeywordCategoryTypeAndFlags() {
        long first = create(model("dwd_order", "1", layer, domain, business, null));
        create(model("dwd_order_item", "3", layer, domain, business, null));
        create(model("app_sales", "4", null, null, null, theme));
        models.changeStatus(owner, first, new StatusInput("0"));

        assertEquals(3, models.list(owner, query(null, null, null, null, null, null)).total());
        assertEquals(2, models.list(owner, query("order", null, null, null, null, null)).total());
        assertEquals(1, models.list(owner, query(null, "trade", "4", null, null, null)).total());
        assertEquals(1, models.list(owner, query(null, null, "3", null, null, null)).total());
        assertEquals(3, models.list(owner, query(null, null, null, "1", "0", null)).total());
        assertEquals(1, models.list(owner, query(null, null, null, null, null, "0")).total());
        assertEquals(0, models.list(owner, query(null, null, null, "2", null, null)).total());
        assertEquals("app_sales", models.list(owner,
            new ModelQuery(null, null, null, null, null, null, 1, 10, "modelName,asc")).list().get(0).modelName());
        assertEquals("dwd_order_item", models.list(owner, query("item", null, null, null, null, null))
            .list().get(0).modelName());
        assertEquals(1, models.list(owner, new ModelQuery(null, null, null, null, null, null, 3, 1, null)).list().size());
        assertEquals(400, status(() -> models.list(owner, query(null, null, "5", null, null, null))));
        assertEquals(400, status(() -> models.list(owner, query(null, null, null, null, "2", null))));
        assertEquals(0, models.list(principal(11, tenant + 1, PERMS), query(null, null, null, null, null, null)).total());
    }

    @Test
    void aModelCodeIsUniqueInsideTheTenant() {
        long id = create(model("dwd_order", "1", layer, domain, business, null));
        assertEquals(409, status(() -> create(model("dwd_order", "2", layer, domain, business, null))));
        long other = create(model("dwd_order_item", "1", layer, domain, business, null));
        assertEquals(409, status(() -> models.update(owner, other, model("dwd_order", "1", layer, domain, business, null))));
        assertEquals("dwd_order_item", models.get(owner, other).modelName());
        assertEquals(404, status(() -> models.update(owner, id + 1000, model("dwd_other", "1", layer, domain, business, null))));
        // Another tenant may use the same model code.
        Principal stranger = principal(11, tenant + 1, PERMS);
        MapSqlParameterSource foreign = new MapSqlParameterSource("tenant", tenant + 1);
        jdbc.update("INSERT INTO dm_category (tenant_id,code,name) VALUES (:tenant,'trade','交易')", foreign);
        jdbc.update("INSERT INTO dm_data_layer (tenant_id,name,eng_name,owner_user_id) "
            + "VALUES (:tenant,'应用层','ads',11)", foreign);
        long foreignLayer = jdbc.queryForObject("SELECT id FROM dm_data_layer WHERE tenant_id=:tenant", foreign,
            Long.class);
        jdbc.update("INSERT INTO dm_theme_domain (tenant_id,code,name,eng_name,owner_user_id,data_layer_id) "
            + "VALUES (:tenant,'A01','别家的主题','other',11,:layer)", foreign.addValue("layer", foreignLayer));
        long foreignTheme = jdbc.queryForObject("SELECT id FROM dm_theme_domain WHERE tenant_id=:tenant", foreign,
            Long.class);
        models.create(stranger, model("dwd_order", "4", null, null, null, foreignTheme));
        assertEquals(1L, jdbc.queryForObject("SELECT count(*) FROM dp_model WHERE tenant_id=:tenant", foreign,
            Long.class));
        assertEquals(2, count("dp_model"));
        Object stamp = stampOf(id);
        models.changeStatus(owner, id, new StatusInput("1"));
        assertEquals(stamp, stampOf(id));
    }

    @Test
    void columnsAreUniquePerModelAndValidateTheirTypeAndElement() {
        long model = create(model("dwd_order", "1", layer, domain, business, null));
        long other = create(model("dwd_order_item", "1", layer, domain, business, null));

        columns.add(owner, model, column("amount", "DECIMAL", element));
        long id = columns.add(owner, model, column("id", "bigint", null));
        assertEquals(409, status(() -> columns.add(owner, model, column("amount", "VARCHAR", null))));
        assertEquals(400, status(() -> columns.add(owner, model, column("bad", "NOSUCH", null))));
        assertEquals(400, status(() -> columns.add(owner, model, column("bad", "VARCHAR", 424242L))));
        assertEquals(404, status(() -> columns.add(owner, model + 1000, column("x", "VARCHAR", null))));
        assertEquals(2, columns.columns(owner, model).size());

        List<ModelColumn> list = columns.columns(owner, model);
        ModelColumn amount = list.stream().filter(c -> c.engName().equals("amount")).findFirst().orElseThrow();
        assertEquals("DECIMAL", amount.columnType());
        assertEquals("金额", amount.dataElementName());
        assertEquals("1", amount.pkFlag());
        assertEquals("1", amount.requiredFlag());
        assertEquals("0", list.stream().filter(c -> c.engName().equals("id")).findFirst().orElseThrow().pkFlag());

        columns.update(owner, model, id, new ModelColumnInput("id", "主键", "BIGINT", 19, null, null, "1", "1", 0,
            null, "1", "备注"));
        ModelColumn renamed = columns.columns(owner, model).stream().filter(c -> c.engName().equals("id"))
            .findFirst().orElseThrow();
        assertEquals("BIGINT", renamed.columnType());
        assertEquals(19, renamed.columnLength());
        assertEquals(409, status(() -> columns.update(owner, model, id, column("amount", "VARCHAR", null))));
        assertEquals(404, status(() -> columns.update(owner, other, id, column("x", "VARCHAR", null))));

        Object stamp = stampOfColumn(id);
        columns.changeStatus(owner, model, id, new StatusInput("1"));
        assertEquals(stamp, stampOfColumn(id));
        columns.changeStatus(owner, model, id, new StatusInput("0"));
        assertEquals("0", columns.columns(owner, model).stream().filter(c -> c.engName().equals("id"))
            .findFirst().orElseThrow().validFlag());
        assertEquals(404, status(() -> columns.changeStatus(owner, model, id + 1000, new StatusInput("0"))));
        assertEquals(404, status(() -> columns.changeStatus(owner, other, id, new StatusInput("0"))));
    }

    @Test
    void businessCategoriesAndStandardsListTheirModels() {
        assertEquals(0, models.ofBusinessCategory(owner, business).size());
        long model = create(withStandard(model("dwd_order", "1", layer, domain, business, null), standard));
        create(model("app_sales", "4", null, null, null, theme));

        List<ModelRef> inBusiness = models.ofBusinessCategory(owner, business);
        assertEquals(1, inBusiness.size());
        assertEquals("dwd_order", inBusiness.get(0).modelName());
        assertEquals("订单", inBusiness.get(0).modelComment());
        assertEquals("0", inBusiness.get(0).status());
        assertEquals(1, models.ofStandard(owner, standard).size());
        assertEquals(404, status(() -> models.ofBusinessCategory(owner, business + 1000)));
        assertEquals(404, status(() -> models.ofStandard(owner, standard + 1000)));
        Principal stranger = principal(11, tenant + 1, PERMS);
        assertEquals(404, status(() -> models.ofBusinessCategory(stranger, business)));
        assertEquals(404, status(() -> models.ofStandard(stranger, standard)));
        // The lists follow the parent's query permission, not the model's.
        Principal reader = principal(11, tenant, Set.of("dp:businesscategory:query", "dp:document:query"));
        assertEquals(1, models.ofBusinessCategory(reader, business).size());
        assertEquals(1, models.ofStandard(reader, standard).size());
        assertEquals(403, status(() -> models.ofBusinessCategory(
            principal(11, tenant, Set.of("dp:document:query")), business)));
    }

    @Test
    void permissionsGateEveryModelEndpoint() {
        long model = create(model("dwd_order", "1", layer, domain, business, null));
        Principal reader = principal(11, tenant, Set.of("dp:model:query", "dp:model:modelcolumn:list"));
        assertEquals("dwd_order", models.get(reader, model).modelName());
        assertEquals(0, columns.columns(reader, model).size());
        assertEquals(403, status(() -> models.list(reader, query(null, null, null, null, null, null))));
        assertEquals(403, status(() -> models.create(reader, model("x", "1", layer, domain, business, null))));
        assertEquals(403, status(() -> models.update(reader, model, model("dwd_order", "1", layer, domain, business, null))));
        assertEquals(403, status(() -> models.changeStatus(reader, model, new StatusInput("0"))));
        assertEquals(403, status(() -> columns.add(reader, model, column("x", "VARCHAR", null))));
        Principal stranger = principal(11, tenant + 1, PERMS);
        assertEquals(404, status(() -> models.get(stranger, model)));
        assertEquals(404, status(() -> columns.columns(stranger, model)));
        assertEquals(404, status(() -> models.update(stranger, model, model("dwd_order", "1", layer, domain, business, null))));
    }

    private long create(ModelInput input) {
        return models.create(owner, input);
    }

    private static ModelInput model(String name, String tableType, Long layer, Long domain, Long business,
        Long theme) {
        return new ModelInput(name, "订单", "trade", tableType, "1", "联系人", "010", "描述", null, "备注",
            layer == null ? null : Long.toString(layer), domain == null ? null : Long.toString(domain),
            business == null ? null : Long.toString(business), theme == null ? null : Long.toString(theme));
    }

    /** The same model, following a standard. */
    private static ModelInput withStandard(ModelInput input, long standardId) {
        return new ModelInput(input.modelName(), input.modelComment(), input.catCode(), input.tableType(),
            input.validFlag(), input.contact(), input.contactNumber(), input.description(),
            Long.toString(standardId), input.remark(), input.dataLayerId(), input.dataDomainId(),
            input.businessCategoryId(), input.themeDomainId());
    }

    private static ModelColumnInput column(String name, String type, Long element) {
        return new ModelColumnInput(name, name.equals("amount") ? "金额" : null, type, null, null, null,
            name.equals("amount") ? "1" : "0", "1", 0, element == null ? null : Long.toString(element), "1", null);
    }

    private static ModelQuery query(String keyword, String catCode, String tableType, String createType,
        String status, String validFlag) {
        return new ModelQuery(keyword, catCode, tableType, createType, status, validFlag, 1, 10, null);
    }

    private long insert(String sql) {
        return jdbc.queryForObject(sql, args(), Long.class);
    }

    private long insert(String sql, String key, long value) {
        return jdbc.queryForObject(sql, args().addValue(key, value), Long.class);
    }

    private MapSqlParameterSource args() {
        return new MapSqlParameterSource("tenant", tenant);
    }

    private Object stampOf(long id) {
        return jdbc.queryForObject("SELECT update_time FROM dp_model WHERE tenant_id=:tenant AND id=:id",
            args().addValue("id", id), Object.class);
    }

    private Object stampOfColumn(long id) {
        return jdbc.queryForObject("SELECT update_time FROM dp_model_column WHERE tenant_id=:tenant AND id=:id",
            args().addValue("id", id), Object.class);
    }

    private int count(String table) {
        Long value = jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE tenant_id=:tenant", args(),
            Long.class);
        return value == null ? -1 : value.intValue();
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
