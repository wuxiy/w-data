package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;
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
import tech.wdata.modeling.ModelingModels.Layer;
import tech.wdata.modeling.ModelingModels.LayerInput;
import tech.wdata.modeling.ModelingModels.LayerQuery;
import tech.wdata.modeling.ModelingModels.Specification;
import tech.wdata.modeling.ModelingModels.SpecificationInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelingDataLayerPostgresTest {
    private static final Set<String> LAYER_PERMS = Set.of(
        "dm:dataLayer:list", "dm:dataLayer:query", "dm:dataLayer:add", "dm:dataLayer:edit", "dm:dataLayer:remove");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private ModelingService service;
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
        service = new ModelingService(jdbc, identity);
        owner = principal(11, tenant);
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource args = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        jdbc.update("DELETE FROM dm_data_layer_specification WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM dm_data_layer WHERE tenant_id IN (:tenants)", args);
    }

    @Test
    void createBringsOutDefaultSpecificationAndListJoinsIt() {
        long id = service.create(owner, layer("贴源层", "ods", "1", 33L, "原始系统"));
        Layer row = service.list(owner, query(null, null, 1, 10, null)).list().get(0);
        assertEquals(Long.toString(id), row.id());
        assertEquals("1", row.validFlag());
        assertEquals("贴源层", row.name());
        assertNotNull(row.specification());
        assertEquals(Long.toString(id), row.specification().dataLayerId());
        assertEquals("", row.specification().prefixName());
        assertEquals("", row.specification().businessEngName());
        assertEquals("33", row.specification().ownerUserId());
        assertEquals("1", row.specification().status());
        Specification spec = service.specification(owner, id);
        assertEquals(row.specification().id(), spec.id());
        assertEquals("33", spec.ownerUserId());
    }

    @Test
    void listIsTenantScopedFilterableAndPaginated() {
        service.create(owner, layer("客户分层", "cus", "1", 11L, null));
        service.create(owner, layer("供应商分层", "sup", "2", 11L, null));
        assertEquals(2, service.list(owner, query(null, null, 1, 10, null)).total());
        assertEquals(1, service.list(owner, query("客户", null, 1, 10, null)).total());
        assertEquals("cus", service.list(owner, query("客户", null, 1, 10, null)).list().get(0).engName());
        assertEquals(1, service.list(owner, query(null, "2", 1, 10, null)).total());
        assertEquals("sup", service.list(owner, query(null, "2", 1, 10, null)).list().get(0).engName());
        assertEquals(1, service.list(owner, query(null, null, 2, 1, null)).list().size());
        assertEquals(0, service.list(owner, query(null, null, 3, 1, null)).list().size());
        assertEquals(0, service.list(principal(11, tenant + 1), query(null, null, 1, 10, null)).total());
        assertEquals(400, status(() -> service.list(owner, query(null, "4", 1, 10, null))));
        assertEquals(400, status(() -> service.list(owner, query(null, null, 0, 10, null))));
        assertEquals(400, status(() -> service.list(owner, query(null, null, 1, 0, null))));
        assertEquals(400, status(() -> service.list(owner, query(null, null, 1, 10, "name,asc"))));
        List<Layer> ascending = service.list(owner, query(null, null, 1, 10, "id,asc")).list();
        assertEquals(2, ascending.size());
        assertTrue(Long.parseLong(ascending.get(0).id()) < Long.parseLong(ascending.get(1).id()));
        assertEquals("cus", ascending.get(0).engName());
        List<Layer> descending = service.list(owner, query(null, null, 1, 10, "id,desc")).list();
        assertEquals(ascending.get(0).id(), descending.get(1).id());
        assertEquals(ascending.get(1).id(), descending.get(0).id());
    }

    @Test
    void layerNameIsUniquePerTenantAmongActiveRows() {
        service.create(owner, layer("重复名", "first", "1", 11L, null));
        assertEquals(409, status(() -> service.create(owner, layer("重复名", "second", "1", 11L, null))));
        assertEquals(1, service.list(owner, query(null, null, 1, 10, null)).total());
        assertEquals(200, status(() -> service.create(principal(11, tenant + 1), layer("重复名", "third", "1", 11L, null))));
        service.create(owner, layer("供应商分层", "supplier", "1", 11L, null));
        long id = Long.parseLong(
            service.list(owner, query("重复名", null, 1, 10, null)).list().get(0).id());
        assertEquals(409, status(() -> {
            service.update(owner, id, layer("供应商分层", "first", "1", 11L, null));
            return null;
        }));
        assertEquals("first", service.list(owner, query("重复名", null, 1, 10, null)).list().get(0).engName());
    }

    @Test
    void changeStatusIsNoOpWhenUnchangedAndTenantScoped() {
        long id = service.create(owner, layer("状态分层", "stat", "1", 11L, null));
        service.changeStatus(owner, id, "0");
        assertEquals("0", layerRow(id).validFlag());
        Object firstWrite = auditStamp("dm_data_layer", id);
        service.changeStatus(owner, id, "0");
        assertEquals(firstWrite, auditStamp("dm_data_layer", id));
        service.changeStatus(owner, id, "1");
        assertNotEquals(firstWrite, auditStamp("dm_data_layer", id));
        assertEquals("1", layerRow(id).validFlag());
        assertEquals(404, status(() -> {
            service.changeStatus(principal(11, tenant + 1), id, "0");
            return null;
        }));
        assertEquals(404, status(() -> service.specification(principal(11, tenant + 1), id)));
    }

    @Test
    void specificationUpdateWritesValidatedFieldsAndRejectsUnknownOwner() {
        long id = service.create(owner, layer("规范分层", "spec", "1", 11L, null));
        service.updateSpecification(owner, id,
            new SpecificationInput("wd_", "cus", "42", "0", "客户域前缀"));
        Specification spec = service.specification(owner, id);
        assertEquals("wd_", spec.prefixName());
        assertEquals("cus", spec.businessEngName());
        assertEquals("42", spec.ownerUserId());
        assertEquals("0", spec.status());
        assertEquals("客户域前缀", spec.description());
        when(identity.getUser(any(), eq(7777L))).thenThrow(
            new ResponseStatusException(HttpStatus.BAD_REQUEST, "用户不存在或已停用"));
        assertEquals(400, status(() -> {
            service.updateSpecification(owner, id,
                new SpecificationInput("wd_", "cus", "7777", "1", null));
            return null;
        }));
        assertEquals(404, status(() -> {
            service.updateSpecification(owner, id + 1,
                new SpecificationInput("wd_", "cus", "42", "1", null));
            return null;
        }));
        assertEquals("0", service.specification(owner, id).status());
    }

    @Test
    void createWithUnknownOwnerRollsTheLayerBack() {
        when(identity.getUser(any(), eq(7777L))).thenThrow(
            new ResponseStatusException(HttpStatus.BAD_REQUEST, "用户不存在或已停用"));
        assertEquals(400, status(() -> transactions.execute(
            tx -> service.create(owner, layer("回滚", "rollback", "1", 7777L, null)))));
        assertEquals(0, service.list(owner, query(null, null, 1, 10, null)).total());
        assertEquals(0, count("SELECT count(*) FROM dm_data_layer_specification WHERE tenant_id=:tenant"));
    }

    @Test
    void missingLayerReturnsNotFound() {
        assertEquals(404, status(() -> {
            service.update(owner, 424242L, layer("缺少", "miss", "1", 11L, null));
            return null;
        }));
        assertEquals(404, status(() -> service.specification(owner, 424242L)));
        assertEquals(0, count("SELECT count(*) FROM dm_data_layer WHERE tenant_id=:tenant"));
    }

    private Layer layerRow(long id) {
        return service.list(owner, query(null, null, 1, 100, "id,asc")).list().stream()
            .filter(row -> row.id().equals(Long.toString(id))).findFirst().orElseThrow();
    }

    private Object auditStamp(String table, long id) {
        return jdbc.queryForObject("SELECT update_time FROM " + table + " WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", tenant).addValue("id", id), Object.class);
    }

    private int count(String sql) {
        Long value = jdbc.queryForObject(sql, new MapSqlParameterSource("tenant", tenant), Long.class);
        return value == null ? -1 : value.intValue();
    }

    private static LayerInput layer(String name, String engName, String category, long owner, String description) {
        return new LayerInput(name, engName, category, Long.toString(owner), description, null);
    }

    private static LayerQuery query(String name, String category, int page, int size, String sort) {
        return new LayerQuery(name, category, page, size, sort);
    }

    private static Principal principal(long user, long tenant) {
        return new Principal(user, tenant, "test-user", false, LAYER_PERMS, "Bearer test", Long.toString(tenant));
    }

    private static int status(Supplier<?> action) {
        try {
            action.get();
            return 200;
        } catch (ResponseStatusException ex) {
            return ex.getStatusCode().value();
        }
    }
}
