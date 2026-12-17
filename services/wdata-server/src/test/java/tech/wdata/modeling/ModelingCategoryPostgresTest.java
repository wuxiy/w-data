package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import java.sql.SQLException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.modeling.ModelingModels.Category;
import tech.wdata.modeling.ModelingModels.CategoryInput;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelingCategoryPostgresTest {
    private static final Set<String> CATEGORY_PERMS = Set.of(
        "dm:category:list", "dm:category:query", "dm:category:add", "dm:category:edit", "dm:category:remove");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private CategoryService service;
    private Principal owner;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-modeling-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        // Categories carry no owner, so the service takes no identity client.
        service = new CategoryService(jdbc);
        owner = principal(11, tenant, CATEGORY_PERMS);
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        jdbc.update("DELETE FROM dm_category WHERE tenant_id IN (:tenants)",
            new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1)));
    }

    @Test
    void treeNestsChildrenAndOrdersBySortThenCode() {
        long trade = create("trade", "交易", "0", 20, null);
        long customer = create("customer", "客户", "0", 10, null);
        long order = create("order", "订单", Long.toString(trade), null, null);
        long refund = create("refund", "退款", Long.toString(trade), 0, null);
        create("legacy", "历史", "0", 10, null);

        List<Category> tree = service.tree(owner);
        assertEquals(3, tree.size());
        assertEquals("customer", tree.get(0).code());
        assertEquals("legacy", tree.get(1).code());
        assertEquals("trade", tree.get(2).code());
        Category tradeNode = tree.get(2);
        assertEquals("0", tradeNode.parentId());
        assertEquals(2, tradeNode.children().size());
        // A null sort order lands as 0, so the two children tie and fall back to the code order.
        assertEquals("order", tradeNode.children().get(0).code());
        assertEquals("refund", tradeNode.children().get(1).code());
        assertEquals(order, Long.parseLong(tradeNode.children().get(0).id()));
        assertEquals(refund, Long.parseLong(tradeNode.children().get(1).id()));
        assertEquals(0, tradeNode.children().get(0).sortOrder());
        assertNull(tradeNode.children().get(1).description());
        assertEquals("1", tradeNode.validFlag());
    }

    @Test
    void codesAreUniqueAmongActiveRowsOfATenant() {
        create("trade", "交易", "0", null, null);
        assertEquals(409, status(() -> create("trade", "撞码", "0", null, null)));
        assertEquals(1, count());
        // Another tenant may use the same code.
        Principal stranger = principal(11, tenant + 1, CATEGORY_PERMS);
        service.create(stranger, new CategoryInput("trade", "别家的交易", "0", null, null, null));
        assertEquals(1, count());
        assertEquals(1, service.tree(stranger).size());
    }

    @Test
    void codeIsImmutableAfterCreate() {
        long id = create("trade", "交易", "0", null, null);
        assertEquals(409, status(() -> service.update(owner, id,
            new CategoryInput("trade2", "交易", "0", null, null, null))));
        assertEquals("trade", codeOf(id));
        // An unchanged code (even with surrounding whitespace) still lets the other fields be saved.
        service.update(owner, id, new CategoryInput(" trade ", "交易域", "0", 5, "描述", "备注"));
        Category row = service.tree(owner).get(0);
        assertEquals("交易域", row.name());
        assertEquals(5, row.sortOrder());
        assertEquals("描述", row.description());
        assertEquals("备注", row.remark());
    }

    @Test
    void movingANodeRefusesItselfItsDescendantAndAMissingParent() {
        long trade = create("trade", "交易", "0", null, null);
        long order = create("order", "订单", Long.toString(trade), null, null);
        long detail = create("detail", "明细", Long.toString(order), null, null);

        assertEquals(409, status(() -> service.update(owner, trade,
            new CategoryInput("trade", "交易", Long.toString(trade), null, null, null))));
        assertEquals(409, status(() -> service.update(owner, trade,
            new CategoryInput("trade", "交易", Long.toString(detail), null, null, null))));
        assertEquals(404, status(() -> service.update(owner, trade,
            new CategoryInput("trade", "交易", "424242", null, null, null))));
        assertEquals("0", service.tree(owner).get(0).parentId());

        service.update(owner, detail, new CategoryInput("detail", "明细", Long.toString(trade), null, null, null));
        Category tradeNode = service.tree(owner).get(0);
        assertEquals(2, tradeNode.children().size());
        // Both children tie on sort order, so they come out in code order.
        assertEquals("detail", tradeNode.children().get(0).code());
        assertEquals("order", tradeNode.children().get(1).code());
        assertEquals(0, tradeNode.children().get(1).children().size());
    }

    @Test
    void otherTenantsRowsAreInvisibleAndUntouchable() {
        long id = create("trade", "交易", "0", null, null);
        Principal stranger = principal(11, tenant + 1, CATEGORY_PERMS);
        assertEquals(0, service.tree(stranger).size());
        assertEquals(404, status(() -> service.update(stranger, id,
            new CategoryInput("trade", "改名", "0", null, null, null))));
        assertEquals(404, status(() -> service.changeStatus(stranger, id, new StatusInput("0"))));
        assertEquals("交易", service.tree(owner).get(0).name());
        assertEquals("1", service.tree(owner).get(0).validFlag());
    }

    @Test
    void statusChangeSkipsNoOpWritesAndReportsMissingRows() {
        long id = create("trade", "交易", "0", null, null);
        Object created = stampOf(id);
        service.changeStatus(owner, id, new StatusInput("1"));
        assertEquals(created, stampOf(id));
        service.changeStatus(owner, id, new StatusInput("0"));
        assertEquals("0", service.tree(owner).get(0).validFlag());
        assertEquals(404, status(() -> service.changeStatus(owner, id + 1000, new StatusInput("0"))));
    }

    @Test
    void permissionsAreEnforcedBeforeAnyLookup() {
        Principal nobody = principal(11, tenant, Set.of("dm:category:query"));
        assertEquals(403, status(() -> service.tree(nobody)));
        assertEquals(403, status(() -> createAs(nobody, "trade", "交易", "0")));
        assertEquals(403, status(() -> service.update(nobody, 1L,
            new CategoryInput("trade", "交易", "0", null, null, null))));
        assertEquals(403, status(() -> service.changeStatus(nobody, 1L, new StatusInput("0"))));
        assertEquals(0, count());
    }

    @Test
    void uniqueIndexIsBackedByTheDatabase() {
        create("trade", "交易", "0", null, null);
        MapSqlParameterSource row = new MapSqlParameterSource("tenant", tenant)
            .addValue("code", "trade").addValue("name", "绕过服务的撞码");
        DuplicateKeyException denied = assertThrows(DuplicateKeyException.class,
            () -> jdbc.update("INSERT INTO dm_category (tenant_id,code,name) VALUES (:tenant,:code,:name)", row));
        assertEquals("23505", ((SQLException) denied.getMostSpecificCause()).getSQLState());
        assertEquals(1, count());
    }

    private long create(String code, String name, String parent, Integer sortOrder, String description) {
        return service.create(owner, new CategoryInput(code, name, parent, sortOrder, description, null));
    }

    private long createAs(Principal principal, String code, String name, String parent) {
        return service.create(principal, new CategoryInput(code, name, parent, null, null, null));
    }

    private Category rowOf(long id) {
        return service.tree(owner).stream()
            .flatMap(root -> flatten(root).stream())
            .filter(item -> item.id().equals(Long.toString(id))).findFirst().orElseThrow();
    }

    private static List<Category> flatten(Category node) {
        List<Category> out = new java.util.ArrayList<>();
        out.add(node);
        for (Category child : node.children()) out.addAll(flatten(child));
        return out;
    }

    private String codeOf(long id) {
        return rowOf(id).code();
    }

    private Object stampOf(long id) {
        return jdbc.queryForObject("SELECT update_time FROM dm_category WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", tenant).addValue("id", id), Object.class);
    }

    private int count() {
        Long value = jdbc.queryForObject("SELECT count(*) FROM dm_category WHERE tenant_id=:tenant",
            new MapSqlParameterSource("tenant", tenant), Long.class);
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
