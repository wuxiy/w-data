package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.modeling.ModelingModels.LayerInput;
import tech.wdata.modeling.ModelingModels.LayerTreeGroup;
import tech.wdata.modeling.ModelingModels.ThemeDomain;
import tech.wdata.modeling.ModelingModels.ThemeDomainInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelingThemeDomainPostgresTest {
    private static final Set<String> THEME_PERMS = Set.of(
        "dm:themeDomain:list", "dm:themeDomain:query", "dm:themeDomain:add", "dm:themeDomain:edit",
        "dm:themeDomain:remove", "dm:dataLayer:list", "dm:dataLayer:add");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private ModelingService service;
    private IdentityClient identity;
    private Principal owner;
    private long layerId;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-modeling-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        service = new ModelingService(jdbc, identity);
        owner = principal(11, tenant, THEME_PERMS);
        layerId = service.create(owner, new LayerInput("贴源层", "ods", "1", "11", null, null));
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource args = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        jdbc.update("DELETE FROM dm_theme_domain WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM dm_data_layer_specification WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM dm_data_layer WHERE tenant_id IN (:tenants)", args);
    }

    @Test
    void treeFollowsQDataCodesAndJoinsTheLayer() {
        long sales = create("销售", "sale", "0");
        long order = create("订单", "order", Long.toString(sales));
        long refund = create("退款", "refund", Long.toString(sales));
        long detail = create("明细", "item", Long.toString(order));

        List<ThemeDomain> tree = service.themeTree(owner);
        assertEquals(1, tree.size());
        ThemeDomain root = tree.get(0);
        assertEquals("A01", root.code());
        assertEquals("贴源层", root.dataLayerName());
        assertEquals(Long.toString(layerId), root.dataLayerId());
        assertEquals(2, root.children().size());
        assertEquals("A01A01", root.children().get(0).code());
        assertEquals(order, Long.parseLong(root.children().get(0).id()));
        assertEquals("A01A02", root.children().get(1).code());
        assertEquals(refund, Long.parseLong(root.children().get(1).id()));
        assertEquals("A01A01A01", root.children().get(0).children().get(0).code());
        assertEquals(detail, Long.parseLong(root.children().get(0).children().get(0).id()));
        assertEquals("11", root.ownerUserId());

        long second = create("会员", "member", "0");
        List<ThemeDomain> roots = service.themeTree(owner);
        assertEquals(2, roots.size());
        assertEquals("A02", roots.get(1).code());
        assertEquals(second, Long.parseLong(roots.get(1).id()));
    }

    @Test
    void treeIsTenantScopedAndOtherTenantsRowsAreNotFound() {
        long id = create("销售", "sale", "0");
        Principal stranger = principal(11, tenant + 1, THEME_PERMS);
        assertEquals(0, service.themeTree(stranger).size());
        assertEquals(404, status(() -> service.updateTheme(stranger, id, input("改名", "renamed", "0"))));
        assertEquals(404, status(() -> service.changeThemeStatus(stranger, id, "0")));
        assertEquals("销售", nameOf(id));
        assertEquals("1", validFlagOf(id));
    }

    @Test
    void movingANodeUnderAnotherParentRecodesItsSubtree() {
        long sales = create("销售", "sale", "0");
        long order = create("订单", "order", Long.toString(sales));
        long detail = create("明细", "item", Long.toString(order));
        long member = create("会员", "member", "0");

        service.updateTheme(owner, order, input("订单", "order", Long.toString(member)));

        assertEquals("A02A01", codeOf(order));
        assertEquals("A02A01A01", codeOf(detail));
        assertEquals("A01", codeOf(sales));
        List<ThemeDomain> tree = service.themeTree(owner);
        assertEquals(0, tree.get(0).children().size());
        assertEquals(1, tree.get(1).children().size());
        assertEquals(order, Long.parseLong(tree.get(1).children().get(0).id()));

        // A node cannot become its own descendant: itself, its child and its grandchild are all refused.
        assertEquals(409, status(() -> service.updateTheme(owner, member, input("会员", "member", Long.toString(member)))));
        assertEquals(409, status(() -> service.updateTheme(owner, member, input("会员", "member", Long.toString(order)))));
        assertEquals(409, status(() -> service.updateTheme(owner, member, input("会员", "member", Long.toString(detail)))));
        assertEquals(404, status(() -> service.updateTheme(owner, member, input("会员", "member", "424242"))));
        assertEquals("A02", codeOf(member));
        assertEquals("A02A01", codeOf(order));
    }

    @Test
    void disablingCascadesDownAndEnablingNeedsAnEnabledParent() {
        long sales = create("销售", "sale", "0");
        long order = create("订单", "order", Long.toString(sales));
        long detail = create("明细", "item", Long.toString(order));

        service.changeThemeStatus(owner, sales, "0");
        assertEquals("0", validFlagOf(sales));
        assertEquals("0", validFlagOf(order));
        assertEquals("0", validFlagOf(detail));

        assertEquals(409, status(() -> service.changeThemeStatus(owner, order, "1")));
        service.changeThemeStatus(owner, sales, "1");
        service.changeThemeStatus(owner, order, "1");
        assertEquals("1", validFlagOf(order));
        // Re-enabling a parent does not re-enable what the cascade switched off below it.
        assertEquals("0", validFlagOf(detail));

        Object stamp = stampOf(order);
        service.changeThemeStatus(owner, order, "1");
        assertEquals(stamp, stampOf(order));
    }

    @Test
    void createNeedsAnExistingLayerParentAndKnownOwner() {
        assertEquals(400, status(() -> create("缺层", "nolayer", "0", "424242")));
        assertEquals(404, status(() -> create("缺上级", "noparent", "424242")));
        when(identity.getUser(any(), eq(7777L))).thenThrow(
            new ResponseStatusException(HttpStatus.BAD_REQUEST, "用户不存在或已停用"));
        assertEquals(400, status(() -> transactions.execute(tx -> {
            service.createTheme(owner, new ThemeDomainInput("缺人", "noowner", "0", Long.toString(layerId),
                "7777", null, null));
            return null;
        })));
        assertEquals(0, count("SELECT count(*) FROM dm_theme_domain WHERE tenant_id=:tenant"));
    }

    @Test
    void activeCodesAreUniqueInsideATenant() {
        long sales = create("销售", "sale", "0");
        MapSqlParameterSource row = new MapSqlParameterSource("tenant", tenant)
            .addValue("layer", layerId).addValue("code", codeOf(sales));
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
            "INSERT INTO dm_theme_domain (tenant_id,code,name,eng_name,parent_id,owner_user_id,data_layer_id) "
                + "VALUES (:tenant,:code,'撞码','clash',0,11,:layer)", row));
        List<LayerTreeGroup> groups = service.layerTree(owner);
        assertEquals(3, groups.size());
        assertEquals("贴源层", groups.get(0).label());
        assertEquals(1, groups.get(0).layers().size());
        assertTrue(groups.get(1).layers().isEmpty());
        assertEquals("贴源层", groups.get(0).layers().get(0).name());
    }

    @Test
    void permissionsAreEnforcedBeforeAnyLookup() {
        Principal nobody = principal(11, tenant, Set.of("dm:dataLayer:list"));
        assertEquals(403, status(() -> service.themeTree(nobody)));
        assertEquals(403, status(() -> service.createTheme(nobody, input("越权", "forbidden", "0"))));
        assertEquals(403, status(() -> service.changeThemeStatus(nobody, 1L, "0")));
        assertEquals(0, count("SELECT count(*) FROM dm_theme_domain WHERE tenant_id=:tenant"));
    }

    private long create(String name, String engName, String parent) {
        return service.createTheme(owner, input(name, engName, parent));
    }

    private ThemeDomainInput input(String name, String engName, String parent) {
        return new ThemeDomainInput(name, engName, parent, Long.toString(layerId), "11", null, null);
    }

    private long create(String name, String engName, String parent, String layer) {
        return service.createTheme(owner,
            new ThemeDomainInput(name, engName, parent, layer, "11", null, null));
    }

    private ThemeDomain row(long id) {
        return service.themeTree(owner).stream()
            .flatMap(root -> flatten(root).stream())
            .filter(item -> item.id().equals(Long.toString(id))).findFirst().orElseThrow();
    }

    private static List<ThemeDomain> flatten(ThemeDomain node) {
        List<ThemeDomain> out = new java.util.ArrayList<>();
        out.add(node);
        for (ThemeDomain child : node.children()) out.addAll(flatten(child));
        return out;
    }

    private String codeOf(long id) {
        return row(id).code();
    }

    private String nameOf(long id) {
        return row(id).name();
    }

    private String validFlagOf(long id) {
        return row(id).validFlag();
    }

    private Object stampOf(long id) {
        return jdbc.queryForObject("SELECT update_time FROM dm_theme_domain WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", tenant).addValue("id", id), Object.class);
    }

    private int count(String sql) {
        Long value = jdbc.queryForObject(sql, new MapSqlParameterSource("tenant", tenant), Long.class);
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
