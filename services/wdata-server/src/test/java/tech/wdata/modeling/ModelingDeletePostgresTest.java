package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;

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
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.modeling.ModelingModels.BusinessCategoryInput;
import tech.wdata.modeling.ModelingModels.CategoryInput;
import tech.wdata.modeling.ModelingModels.CodeInput;
import tech.wdata.modeling.ModelingModels.CodeMapInput;
import tech.wdata.modeling.ModelingModels.DataDomainInput;
import tech.wdata.modeling.ModelingModels.DataElementInput;
import tech.wdata.modeling.ModelingModels.LayerInput;
import tech.wdata.modeling.ModelingModels.ModelColumnInput;
import tech.wdata.modeling.ModelingModels.ModelInput;
import tech.wdata.modeling.ModelingModels.RuleRelInput;
import tech.wdata.modeling.ModelingModels.StandardInput;
import tech.wdata.modeling.ModelingModels.ThemeDomainInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/**
 * Every delete in the modeling domain is a logical delete that refuses to orphan a reference. One chain of
 * records exercises each refusal and the exact message, then free records show that deletes go through
 * and take their children with them.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelingDeletePostgresTest {
    private static final Set<String> PERMS = Set.of("dm:dataLayer:list", "dm:dataLayer:add", "dm:dataLayer:remove",
        "dm:themeDomain:list", "dm:themeDomain:add", "dm:themeDomain:remove", "dm:dataDomain:list",
        "dm:dataDomain:add", "dm:dataDomain:edit", "dm:dataDomain:remove", "dm:businesscategory:list", "dm:businesscategory:add",
        "dm:businesscategory:edit", "dm:businesscategory:query", "dm:businesscategory:remove", "dm:category:list", "dm:category:add",
        "dm:category:remove", "dp:dataElem:query", "dp:dataElem:add", "dp:dataElem:edit", "dp:dataElem:remove",
        "dp:document:query", "dp:document:add", "dp:document:remove", "dp:model:list", "dp:model:query",
        "dp:model:add",
        "dp:model:remove", "dp:model:modelcolumn:list", "dp:model:modelcolumn:add",
        "dp:model:modelcolumn:remove");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private ModelingService planning;
    private DataDomainService domains;
    private BusinessCategoryService business;
    private CategoryService categories;
    private DataElementService elements;
    private DataElementCodeService codes;
    private StandardService standards;
    private ModelService models;
    private ModelColumnService columns;
    private Principal owner;
    private long category;
    private long childCategory;
    private long layer;
    private long theme;
    private long childTheme;
    private long domain;
    private long businessCategory;
    private long standard;
    private long element;
    private long frozenModel;
    private long frozenColumn;
    private long freeModel;
    private long freeColumn;
    private long codeTable;
    private long code;
    private long map;
    private long rule;
    private long asset;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-modeling-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        TransactionTemplate transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        IdentityClient identity = identityClient();
        planning = new ModelingService(jdbc, identity);
        domains = new DataDomainService(jdbc, identity);
        business = new BusinessCategoryService(jdbc, identity);
        categories = new CategoryService(jdbc);
        elements = new DataElementService(jdbc, identity);
        codes = new DataElementCodeService(jdbc);
        standards = new StandardService(jdbc);
        models = new ModelService(jdbc);
        columns = new ModelColumnService(jdbc);
        owner = principal(11, tenant, PERMS);

        category = categories.create(owner, new CategoryInput("trade", "交易", "0", 0, null, null));
        childCategory = categories.create(owner, new CategoryInput("trade.child", "订单", Long.toString(category), 0,
            null, null));
        layer = planning.create(owner, new LayerInput("公共层", "dwd", "2", "11", null, null));
        theme = planning.createTheme(owner, new ThemeDomainInput("销售", "sales", "0", Long.toString(layer), "11",
            null, null));
        childTheme = planning.createTheme(owner, new ThemeDomainInput("零售", "retail", Long.toString(theme),
            Long.toString(layer), "11", null, null));
        domain = domains.create(owner, new DataDomainInput("订单域", "order", "11", null, null));
        businessCategory = business.create(owner, new BusinessCategoryInput("0", "交易", "trade",
            List.of(Long.toString(domain)), 0, "11", null, null));
        standard = standards.create(owner, new StandardInput("GB 1", "基础", "1", "3", null, null, null, null, null,
            null, null, null, null, null));
        element = elements.create(owner, new DataElementInput("金额", "amount", "trade", "1", "DECIMAL", null, null,
            null, null, Long.toString(standard)));
        // A model that was carried into Doris: published, with a materialization record, so nothing below
        // it may be deleted any more.
        frozenModel = models.create(owner, new ModelInput("dwd_frozen", "已物化的模型", "trade", "1", "1", null,
            null, null, Long.toString(standard), null, Long.toString(layer), Long.toString(domain),
            Long.toString(businessCategory), null));
        frozenColumn = columns.add(owner, frozenModel, new ModelColumnInput("amount", "金额", "DECIMAL", 10, 2, null,
            "0", "1", 1, Long.toString(element), "1", null));
        jdbc.update("INSERT INTO dp_model_materialized (tenant_id,model_id,model_name,model_alias,datasource_id,"
            + "datasource_name,datasource_database,status,message) VALUES (:tenant,:model,'dwd_frozen','已物化的模型',"
            + "31,'分析库','analytics','3','建表语句已执行，列核对一致')", args().addValue("model", frozenModel));
        jdbc.update("UPDATE dp_model SET status='1', datasource_id=31 WHERE tenant_id=:tenant AND id=:model",
            args().addValue("model", frozenModel));
        freeModel = models.create(owner, new ModelInput("app_free", "未发布的模型", "trade", "4", "1", null, null,
            null, null, null, null, null, null, Long.toString(theme)));
        freeColumn = columns.add(owner, freeModel, new ModelColumnInput("id", null, "BIGINT", null, null, null, "1",
            "1", 1, null, "1", null));
        // A code table nobody refers to, with one row of each child kind.
        codeTable = elements.create(owner, new DataElementInput("性别代码", "gender_code", "trade", "2", "VARCHAR",
            null, null, null, null, null));
        code = codes.addCode(owner, codeTable, new CodeInput("1", "男", null));
        map = codes.addMap(owner, codeTable, new CodeMapInput("M", "1", null));
        rule = new DataElementRelationService(jdbc, null, transactions).addRule(owner, codeTable,
            new RuleRelInput("1", "NOT_NULL", "非空校验", "1", null, null, null, null, null, null, null));
        asset = jdbc.queryForObject("INSERT INTO dp_data_elem_asset_rel (tenant_id,data_element_id,datasource_id,"
            + "datasource_name,datasource_type,table_name,column_name) VALUES (:tenant,:element,31,'分析库','Doris',"
            + "'t','c') RETURNING id", args().addValue("element", codeTable), Long.class);
    }

    private static IdentityClient identityClient() {
        IdentityClient identity = org.mockito.Mockito.mock(IdentityClient.class);
        org.mockito.Mockito.when(identity.getUser(org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.anyLong())).thenAnswer(call -> new Person(
                Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        return identity;
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        for (String table : List.of("dp_model_materialized", "dp_model_column", "dp_model",
                "dp_data_elem_asset_rel", "dp_data_elem_rule_rel", "dp_code_map", "dp_data_elem_code",
                "dp_data_elem", "dp_document", "dm_business_domain_rel", "dm_business_category",
                "dm_data_domain", "dm_theme_domain", "dm_data_layer_specification", "dm_data_layer",
                "dm_category")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    @Test
    void aRecordThatIsStillReferredToIsNotDeletedAndTheMessageSaysWhy() {
        assertEquals(409, status(() -> planning.deleteLayer(owner, layer)));
        assertEquals("数仓分层被主题域或模型引用，不能删除", message(() -> planning.deleteLayer(owner, layer)));
        assertEquals(409, status(() -> planning.deleteTheme(owner, theme)));
        assertEquals("主题域有下级或被模型引用，不能删除", message(() -> planning.deleteTheme(owner, theme)));
        assertEquals(409, status(() -> domains.delete(owner, domain)));
        assertEquals("数据分域被业务分类关联或被模型引用，不能删除", message(() -> domains.delete(owner, domain)));
        assertEquals(409, status(() -> business.delete(owner, businessCategory)));
        assertEquals("业务分类有下级或被模型引用，不能删除", message(() -> business.delete(owner, businessCategory)));
        assertEquals(409, status(() -> categories.delete(owner, category)));
        assertEquals("类目有下级，或被数据元、标准、模型引用，不能删除", message(() -> categories.delete(owner, category)));
        assertEquals(409, status(() -> elements.delete(owner, element)));
        assertEquals("数据元被模型字段关联，不能删除", message(() -> elements.delete(owner, element)));
        assertEquals(409, status(() -> standards.delete(owner, standard)));
        assertEquals("标准被数据元或模型引用，不能删除", message(() -> standards.delete(owner, standard)));
        assertEquals(409, status(() -> models.delete(owner, frozenModel)));
        assertEquals("模型有物化记录，不能删除", message(() -> models.delete(owner, frozenModel)));
        assertEquals(409, status(() -> columns.delete(owner, frozenModel, frozenColumn)));
        assertEquals("已发布或已有物化记录的模型不能删除字段", message(
            () -> columns.delete(owner, frozenModel, frozenColumn)));
        // Nothing above deleted anything.
        assertEquals(0, count("SELECT count(*) FROM dp_model WHERE tenant_id=:tenant AND del_flag='1'"));
        assertEquals(0, count("SELECT count(*) FROM dm_data_layer WHERE tenant_id=:tenant AND del_flag='1'"));
        assertEquals(2, count("SELECT count(*) FROM dp_model_column WHERE tenant_id=:tenant AND del_flag='0'"));
    }

    @Test
    void onceTheReferencesAreGoneEachDeleteGoesThroughAndTakesItsChildren() {
        // The free model loses its column, then goes; its column goes with it.
        columns.delete(owner, freeModel, freeColumn);
        assertEquals(0, columns.columns(owner, freeModel).size());
        models.delete(owner, freeModel);
        assertEquals(404, status(() -> models.get(owner, freeModel)));
        assertEquals(0, models.list(owner, new ModelingModels.ModelQuery("app_free", null, null, null, null, null, 1,
            10, null)).total());
        assertEquals(1, count("SELECT count(*) FROM dp_model_column WHERE tenant_id=:tenant AND del_flag='1'"));

        // The theme lost its model; the child theme is free, so it goes first and the theme follows.
        assertEquals(409, status(() -> planning.deleteTheme(owner, theme)));
        planning.deleteTheme(owner, childTheme);
        planning.deleteTheme(owner, theme);
        assertEquals(0, planning.themeTree(owner).size());

        // A child category blocks its parent until the child is gone; the child itself is free.
        assertEquals(409, status(() -> categories.delete(owner, category)));
        categories.delete(owner, childCategory);
        // The parent is still referred to by the element and the frozen model.
        assertEquals(409, status(() -> categories.delete(owner, category)));

        // The code table takes its dictionary, mapping, rule relation and asset relation with it.
        assertEquals(1, codes.codes(owner, codeTable).size());
        elements.delete(owner, codeTable);
        assertEquals(404, status(() -> elements.get(owner, codeTable)));
        assertEquals(1, retired("dp_data_elem_code", code));
        assertEquals(1, retired("dp_code_map", map));
        assertEquals(1, retired("dp_data_elem_rule_rel", rule));
        assertEquals(1, retired("dp_data_elem_asset_rel", asset));
        assertEquals(0, count("SELECT count(*) FROM dp_data_elem_code WHERE tenant_id=:tenant AND del_flag='0'"));
        assertEquals(404, status(() -> codes.codes(owner, codeTable)));

        // A layer takes its default specification with it; a business category takes its data-domain links.
        long freeLayer = planning.create(owner, new LayerInput("应用层", "ads", "3", "11", null, null));
        planning.deleteLayer(owner, freeLayer);
        assertEquals(1, count("SELECT count(*) FROM dm_data_layer_specification WHERE tenant_id=:tenant "
            + "AND del_flag='1'"));
        assertEquals(0, planning.layerTree(owner).get(2).layers().size());
        assertEquals(1, count("SELECT count(*) FROM dm_data_layer WHERE tenant_id=:tenant AND del_flag='0'"));
        long freeDomain = domains.create(owner, new DataDomainInput("会员域", "member", "11", null, null));
        long freeBusiness = business.create(owner, new BusinessCategoryInput("0", "会员", "member",
            List.of(Long.toString(freeDomain)), 0, "11", null, null));
        assertEquals(409, status(() -> domains.delete(owner, freeDomain)));
        // An enabled category is read-only in qData's page; it has to be disabled before it can go.
        assertEquals(409, status(() -> business.delete(owner, freeBusiness)));
        assertEquals("请先停用业务分类再删除", message(() -> business.delete(owner, freeBusiness)));
        business.changeStatus(owner, freeBusiness, new ModelingModels.StatusInput("0"));
        business.delete(owner, freeBusiness);
        assertEquals(0, count("SELECT count(*) FROM dm_business_domain_rel WHERE tenant_id=:tenant "
            + "AND business_category_id=" + freeBusiness));
        domains.delete(owner, freeDomain);
        assertEquals(404, status(() -> domains.changeStatus(owner, freeDomain,
            new ModelingModels.StatusInput("0"))));
        // A standard nobody refers to goes; a business category with children does not.
        long freeStandard = standards.create(owner, new StandardInput("GB 2", "安全", "1", "3", null, null, null,
            null, null, null, null, null, null, null));
        standards.delete(owner, freeStandard);
        assertEquals(404, status(() -> standards.get(owner, freeStandard)));
        long parent = business.create(owner, new BusinessCategoryInput("0", "父类", "parent", List.of(), 0, "11",
            null, null));
        business.create(owner, new BusinessCategoryInput(Long.toString(parent), "子类", "child", List.of(), 0, "11",
            null, null));
        assertEquals(409, status(() -> business.delete(owner, parent)));
        assertEquals("业务分类有下级或被模型引用，不能删除", message(() -> business.delete(owner, parent)));
    }

    @Test
    void everyDeleteNeedsItsRemovePermissionAndStaysInsideTheTenant() {
        Set<String> withoutRemove = new java.util.HashSet<>(PERMS);
        withoutRemove.removeIf(permission -> permission.endsWith(":remove"));
        Principal editor = new Principal(11, tenant, "test-user", false, withoutRemove, "Bearer test", Long.toString(tenant));
        assertEquals(403, status(() -> planning.deleteLayer(editor, layer)));
        assertEquals(403, status(() -> planning.deleteTheme(editor, theme)));
        assertEquals(403, status(() -> domains.delete(editor, domain)));
        assertEquals(403, status(() -> business.delete(editor, businessCategory)));
        assertEquals(403, status(() -> categories.delete(editor, category)));
        assertEquals(403, status(() -> elements.delete(editor, element)));
        assertEquals(403, status(() -> standards.delete(editor, standard)));
        assertEquals(403, status(() -> models.delete(editor, freeModel)));
        assertEquals(403, status(() -> columns.delete(editor, freeModel, freeColumn)));
        Principal stranger = principal(11, tenant + 1, PERMS);
        assertEquals(404, status(() -> planning.deleteLayer(stranger, layer)));
        assertEquals(404, status(() -> domains.delete(stranger, domain)));
        assertEquals(404, status(() -> business.delete(stranger, businessCategory)));
        assertEquals(404, status(() -> categories.delete(stranger, category)));
        assertEquals(404, status(() -> elements.delete(stranger, element)));
        assertEquals(404, status(() -> standards.delete(stranger, standard)));
        assertEquals(404, status(() -> models.delete(stranger, freeModel)));
        assertEquals(404, status(() -> columns.delete(stranger, freeModel, freeColumn)));
        assertEquals(0, count("SELECT count(*) FROM dp_model WHERE tenant_id=:tenant AND del_flag='1'"));
        // Deleting the same thing twice is a 404 the second time.
        categories.delete(owner, childCategory);
        assertEquals(404, status(() -> categories.delete(owner, childCategory)));
    }

    private int retired(String table, long id) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE tenant_id=:tenant AND id=:id "
            + "AND del_flag='1'", args().addValue("id", id), Integer.class);
    }

    private int count(String sql) {
        Integer value = jdbc.queryForObject(sql, args(), Integer.class);
        return value == null ? -1 : value;
    }

    private MapSqlParameterSource args() {
        return new MapSqlParameterSource("tenant", tenant);
    }

    private static Principal principal(long user, long tenant, Set<String> permissions) {
        return new Principal(user, tenant, "test-user", false, permissions, "Bearer test", Long.toString(tenant));
    }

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

    private static String message(Action action) {
        try {
            action.run();
            return null;
        } catch (ResponseStatusException ex) {
            return ex.getReason();
        }
    }
}
