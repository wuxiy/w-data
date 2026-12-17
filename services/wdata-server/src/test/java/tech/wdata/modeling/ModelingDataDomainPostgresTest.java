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
import tech.wdata.modeling.ModelingModels.DataDomain;
import tech.wdata.modeling.ModelingModels.DataDomainInput;
import tech.wdata.modeling.ModelingModels.DataDomainQuery;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelingDataDomainPostgresTest {
    private static final Set<String> DOMAIN_PERMS = Set.of(
        "dm:dataDomain:list", "dm:dataDomain:query", "dm:dataDomain:add", "dm:dataDomain:edit", "dm:dataDomain:remove");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private DataDomainService service;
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
        service = new DataDomainService(jdbc, identity);
        owner = principal(11, tenant, DOMAIN_PERMS);
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        jdbc.update("DELETE FROM dm_data_domain WHERE tenant_id IN (:tenants)",
            new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1)));
    }

    @Test
    void listIsTenantScopedFilterableAndSorted() {
        service.create(owner, domain("客户域", "customer", "客户相关的数据"));
        service.create(owner, domain("供应商域", "supplier", null));
        assertEquals(2, service.list(owner, query(null, null, 1, 10, null)).total());
        assertEquals("customer", service.list(owner, query("客户", null, 1, 10, null)).list().get(0).engName());
        assertEquals("supplier", service.list(owner, query(null, "supplier", 1, 10, null)).list().get(0).engName());
        assertEquals(0, service.list(owner, query(null, "no-such", 1, 10, null)).total());
        assertEquals(1, service.list(owner, query(null, null, 2, 1, null)).list().size());
        assertEquals(0, service.list(owner, query(null, null, 3, 1, null)).list().size());
        List<DataDomain> ascending = service.list(owner, query(null, null, 1, 10, "id,asc")).list();
        assertEquals("customer", ascending.get(0).engName());
        assertEquals("supplier", service.list(owner, query(null, null, 1, 10, "id,desc")).list().get(0).engName());
        assertEquals(0, service.list(principal(11, tenant + 1, DOMAIN_PERMS), query(null, null, 1, 10, null)).total());
        assertEquals(400, status(() -> service.list(owner, query(null, null, 0, 10, null))));
        assertEquals(400, status(() -> service.list(owner, query(null, null, 1, 10, "name,asc"))));
    }

    @Test
    void createAndUpdateEnforceNameUniqueAndValidatedFields() {
        long id = service.create(owner, domain("重复名", "first", null));
        assertEquals(409, status(() -> service.create(owner, domain("重复名", "second", null))));
        DataDomain row = service.list(owner, query(null, null, 1, 10, null)).list().get(0);
        assertEquals(Long.toString(id), row.id());
        assertEquals("1", row.validFlag());
        assertEquals("11", row.ownerUserId());

        service.update(owner, id, domain("改名", "renamed", "更新后的描述"));
        row = service.list(owner, query(null, null, 1, 10, null)).list().get(0);
        assertEquals("改名", row.name());
        assertEquals("renamed", row.engName());
        assertEquals("更新后的描述", row.description());

        long other = service.create(owner, domain("另一个", "other", null));
        assertEquals(409, status(() -> service.update(owner, other, domain("改名", "clash", null))));
        assertEquals("另一个", rowOf(other).name());
        assertEquals("改名", rowOf(id).name());
        assertEquals(404, status(() -> service.update(owner, id + 1000, domain("不存在", "missing", null))));
    }

    @Test
    void unknownOwnerOrInvalidInputWritesNothing() {
        when(identity.getUser(any(), eq(7777L))).thenThrow(
            new ResponseStatusException(HttpStatus.BAD_REQUEST, "用户不存在或已停用"));
        assertEquals(400, status(() -> transactions.execute(tx -> {
            service.create(owner, new DataDomainInput("缺负责人", "noowner", "7777", null, null));
            return null;
        })));
        assertEquals(0, count());
    }

    @Test
    void statusChangesSkipNoOpWrites() {
        long id = service.create(owner, domain("客户域", "customer", null));
        Object created = stampOf(id);
        service.changeStatus(owner, id, new StatusInput("1"));
        assertEquals(created, stampOf(id));
        service.changeStatus(owner, id, new StatusInput("0"));
        assertEquals("0", service.list(owner, query(null, null, 1, 10, null)).list().get(0).validFlag());
        assertEquals(404, status(() -> service.changeStatus(owner, id + 1000, new StatusInput("0"))));
    }

    @Test
    void permissionsAreEnforced() {
        Principal nobody = principal(11, tenant, Set.of("dm:dataDomain:query"));
        assertEquals(403, status(() -> service.list(nobody, query(null, null, 1, 10, null))));
        assertEquals(403, status(() -> service.create(nobody, domain("越权", "forbidden", "11"))));
        assertEquals(0, count());
    }

    private static DataDomainInput domain(String name, String engName, String description) {
        return new DataDomainInput(name, engName, "11", description, null);
    }

    private static DataDomainQuery query(String name, String engName, int page, int size, String sort) {
        return new DataDomainQuery(name, engName, page, size, sort);
    }

    private DataDomain rowOf(long id) {
        return service.list(owner, query(null, null, 1, 100, "id,asc")).list().stream()
            .filter(row -> row.id().equals(Long.toString(id))).findFirst().orElseThrow();
    }

    private Object stampOf(long id) {
        return jdbc.queryForObject("SELECT update_time FROM dm_data_domain WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", tenant).addValue("id", id), Object.class);
    }

    private int count() {
        Long value = jdbc.queryForObject("SELECT count(*) FROM dm_data_domain WHERE tenant_id=:tenant",
            new MapSqlParameterSource("tenant", tenant), Long.class);
        return value == null ? -1 : value.intValue();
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
}
