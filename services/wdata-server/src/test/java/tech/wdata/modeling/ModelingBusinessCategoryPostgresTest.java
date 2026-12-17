package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.modeling.ModelingModels.BusinessCategory;
import tech.wdata.modeling.ModelingModels.BusinessCategoryInput;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelingBusinessCategoryPostgresTest {
    private static final Set<String> CATEGORY_PERMS = Set.of("dm:businesscategory:list", "dm:businesscategory:query",
        "dm:businesscategory:add", "dm:businesscategory:edit", "dm:businesscategory:remove");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private BusinessCategoryService service;
    private IdentityClient identity;
    private Principal owner;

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
        service = new BusinessCategoryService(jdbc, identity);
        owner = principal(11, tenant, CATEGORY_PERMS);
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource args = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        jdbc.update("DELETE FROM dm_business_domain_rel WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM dm_business_category WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM dm_data_domain WHERE tenant_id IN (:tenants)", args);
    }

    @Test
    void treeNestsChildrenDerivesCodesAndCarriesTheDataDomains() {
        long customer = domain("客户域", "customer");
        long orderDomain = domain("订单域", "order");
        long trade = create("交易", "trade", 0, customer, orderDomain);
        long order = create("订单", "order", trade, orderDomain);
        create("退款", "refund", trade);

        List<BusinessCategory> tree = service.tree(owner);
        assertEquals(1, tree.size());
        BusinessCategory root = tree.get(0);
        assertEquals("A01", root.code());
        assertEquals("0", root.parentId());
        assertEquals("交易", root.name());
        assertEquals("trade", root.engName());
        assertEquals("11", root.ownerUserId());
        assertEquals(2, root.dataDomains().size());
        assertEquals("客户域", root.dataDomains().get(0).name());
        assertEquals("customer", root.dataDomains().get(0).engName());
        assertEquals(Long.toString(orderDomain), root.dataDomains().get(1).id());
        assertEquals(2, root.children().size());
        assertEquals("A01A01", root.children().get(0).code());
        assertEquals(order, Long.parseLong(root.children().get(0).id()));
        assertEquals(1, root.children().get(0).dataDomains().size());
        assertEquals("订单域", root.children().get(0).dataDomains().get(0).name());
        assertEquals("A01A02", root.children().get(1).code());
        assertEquals(0, root.children().get(1).dataDomains().size());

        BusinessCategory detail = service.get(owner, order);
        assertEquals(Long.toString(order), detail.id());
        assertEquals(Long.toString(trade), detail.parentId());
        assertEquals("订单", detail.name());
        assertEquals("订单域", detail.dataDomains().get(0).name());
        assertEquals(404, status(() -> service.get(owner, order + 1000)));
    }

    @Test
    void anEnabledCategoryRefusesEditsUntilItIsDisabled() {
        long trade = create("交易", "trade", 0);
        assertEquals("1", rowOf(trade).validFlag());
        assertEquals(409, status(() -> service.update(owner, trade, input("交易", "trade", 0))));
        assertEquals("交易", rowOf(trade).name());

        service.changeStatus(owner, trade, new StatusInput("0"));
        service.update(owner, trade, input("交易域", "trade", 0));
        assertEquals("交易域", rowOf(trade).name());
        assertEquals("0", rowOf(trade).validFlag());
    }

    @Test
    void editingReplacesTheRelatedDomainsAndRefusesUnknownOnes() {
        long first = domain("客户域", "customer");
        long second = domain("订单域", "order");
        long third = domain("退款域", "refund");
        long trade = create("交易", "trade", 0, first, second, second);
        assertEquals(2, service.get(owner, trade).dataDomains().size());

        service.changeStatus(owner, trade, new StatusInput("0"));
        service.update(owner, trade, input("交易", "trade", 0, second, third));
        assertEquals(List.of("订单域", "退款域"), service.get(owner, trade).dataDomains().stream()
            .map(item -> item.name()).toList());

        assertEquals(400, status(() -> service.update(owner, trade, input("交易", "trade", 0, third, 424242L))));
        assertEquals("交易", rowOf(trade).name());
        assertEquals(List.of("订单域", "退款域"), service.get(owner, trade).dataDomains().stream()
            .map(item -> item.name()).toList());

        service.update(owner, trade, input("交易", "trade", 0));
        assertEquals(0, service.get(owner, trade).dataDomains().size());
        assertEquals(404, status(() -> service.update(owner, trade,
            new BusinessCategoryInput("424242", "交易", "trade", List.of(), null, "11", null, null))));
    }

    @Test
    void movingANodeRefusesItselfAndItsDescendantsAndRecodesTheSubtree() {
        long trade = create("交易", "trade", 0);
        long order = create("订单", "order", trade);
        long detail = create("明细", "detail", order);
        long member = create("会员", "member", 0);

        service.changeStatus(owner, member, new StatusInput("0"));
        service.update(owner, member, input("会员", "member", order));
        // The moved node becomes the next sibling of the parent's existing child.
        assertEquals("A01A01A02", rowOf(member).code());

        service.changeStatus(owner, trade, new StatusInput("0"));
        assertEquals(409, status(() -> service.update(owner, trade, input("交易", "trade", trade))));
        assertEquals(409, status(() -> service.update(owner, trade, input("交易", "trade", detail))));
        assertEquals(409, status(() -> service.update(owner, trade, input("交易", "trade", member))));
        assertEquals(404, status(() -> service.update(owner, trade, input("交易", "trade", 424242L))));
        assertEquals("A01", rowOf(trade).code());

        service.update(owner, order, input("订单", "order", 0));
        assertEquals("A02", rowOf(order).code());
        assertEquals("A02A01", rowOf(detail).code());
        assertEquals("A02A02", rowOf(member).code());
    }

    @Test
    void disablingCascadesDownAndEnablingNeedsAnEnabledParent() {
        long trade = create("交易", "trade", 0);
        long order = create("订单", "order", trade);
        long detail = create("明细", "detail", order);

        service.changeStatus(owner, trade, new StatusInput("0"));
        assertEquals("0", rowOf(trade).validFlag());
        assertEquals("0", rowOf(order).validFlag());
        assertEquals("0", rowOf(detail).validFlag());

        assertEquals(409, status(() -> service.changeStatus(owner, order, new StatusInput("1"))));
        service.changeStatus(owner, trade, new StatusInput("1"));
        service.changeStatus(owner, order, new StatusInput("1"));
        assertEquals("1", rowOf(order).validFlag());
        // Re-enabling a parent does not re-enable what the cascade switched off below it.
        assertEquals("0", rowOf(detail).validFlag());

        Object stamp = stampOf(order);
        service.changeStatus(owner, order, new StatusInput("1"));
        assertEquals(stamp, stampOf(order));
    }

    @Test
    void otherTenantsRowsAreInvisibleAndUntouchable() {
        long trade = create("交易", "trade", 0);
        Principal stranger = principal(11, tenant + 1, CATEGORY_PERMS);
        assertEquals(0, service.tree(stranger).size());
        assertEquals(404, status(() -> service.get(stranger, trade)));
        assertEquals(404, status(() -> service.changeStatus(stranger, trade, new StatusInput("0"))));
        assertEquals(404, status(() -> service.update(stranger, trade, input("改名", "renamed", 0))));
        assertEquals("交易", rowOf(trade).name());
        assertEquals("1", rowOf(trade).validFlag());
    }

    @Test
    void anUnknownOwnerLeavesNoCategoryAndNoRelationBehind() {
        long customer = domain("客户域", "customer");
        when(identity.getUser(any(), eq(7777L))).thenThrow(
            new ResponseStatusException(HttpStatus.BAD_REQUEST, "用户不存在或已停用"));
        assertEquals(400, status(() -> transactions.execute(tx -> {
            service.create(owner, new BusinessCategoryInput("0", "缺负责人", "noowner",
                List.of(Long.toString(customer)), null, "7777", null, null));
            return null;
        })));
        assertEquals(0, count("dm_business_category"));
        assertEquals(0, count("dm_business_domain_rel"));
    }

    @Test
    void permissionsAreEnforcedBeforeAnyLookup() {
        Principal nobody = principal(11, tenant, Set.of("dm:businesscategory:query"));
        assertEquals(403, status(() -> service.tree(nobody)));
        assertEquals(403, status(() -> service.create(nobody, input("越权", "forbidden", 0))));
        assertEquals(403, status(() -> service.update(nobody, 1L, input("越权", "forbidden", 0))));
        assertEquals(403, status(() -> service.changeStatus(nobody, 1L, new StatusInput("0"))));
        assertEquals(0, count("dm_business_category"));
    }

    private long domain(String name, String engName) {
        return jdbc.queryForObject("INSERT INTO dm_data_domain (tenant_id,name,eng_name,owner_user_id) "
            + "VALUES (:tenant,:name,:engName,11) RETURNING id", new MapSqlParameterSource("tenant", tenant)
                .addValue("name", name).addValue("engName", engName), Long.class);
    }

    private long create(String name, String engName, long parent, long... domains) {
        return service.create(owner, input(name, engName, parent, domains));
    }

    private static BusinessCategoryInput input(String name, String engName, long parent, long... domains) {
        return new BusinessCategoryInput(Long.toString(parent), name, engName,
            java.util.Arrays.stream(domains).mapToObj(Long::toString).toList(), null, "11", null, null);
    }

    private BusinessCategory rowOf(long id) {
        return service.get(owner, id);
    }

    private Object stampOf(long id) {
        return jdbc.queryForObject("SELECT update_time FROM dm_business_category WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", tenant).addValue("id", id), Object.class);
    }

    private int count(String table) {
        Long value = jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE tenant_id=:tenant",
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
