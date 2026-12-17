package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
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
import tech.wdata.datasource.DatasourceService;
import tech.wdata.modeling.ModelingModels.AssetRelInput;
import tech.wdata.modeling.ModelingModels.RuleRelInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelingDataElementRelationPostgresTest {
    private static final Set<String> ELEMENT_PERMS = Set.of("dp:dataElem:list", "dp:dataElem:query",
        "dp:dataElem:add", "dp:dataElem:edit", "dp:dataElem:remove");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private DataElementRelationService service;
    private DatasourceService datasources;
    private Principal owner;
    private long element;
    private long other;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-modeling-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        // The datasource domain's own decision is covered by DatasourceDiscoverPostgresTest; here it is a stand-in.
        datasources = mock(DatasourceService.class);
        service = new DataElementRelationService(jdbc, datasources, transactions);
        owner = principal(11, tenant, ELEMENT_PERMS);
        jdbc.update("INSERT INTO dm_category (tenant_id,code,name) VALUES (:tenant,'trade','交易')",
            new MapSqlParameterSource("tenant", tenant));
        element = element("性别代码", "gender_code", "2");
        other = element("学历", "education", "1");
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource args = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        for (String table : List.of("dp_data_elem_asset_rel", "dp_data_elem_rule_rel", "dp_data_elem", "dm_category")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", args);
        }
    }

    @Test
    void aRuleIsRelatedOncePerKindAndOnlyByCode() {
        long audit = service.addRule(owner, element, rule("1", "NOT_NULL", "非空校验", "1"));
        service.addRule(owner, element, rule("2", "NOT_NULL", "非空清洗", "1"));
        assertEquals(409, status(() -> service.addRule(owner, element, rule("1", "NOT_NULL", "重复", "1"))));

        List<tech.wdata.modeling.ModelingModels.RuleRel> rules = service.rules(owner, element);
        assertEquals(2, rules.size());
        assertEquals("NOT_NULL", rules.get(0).ruleCode());
        assertEquals("非空校验", rules.get(0).ruleName());
        assertEquals("1", rules.get(0).type());
        assertEquals("1", rules.get(0).status());
        assertEquals("完整性", rules.get(0).dimensionType());
        assertEquals("2", rules.get(1).type());
        assertEquals(Long.toString(element), rules.get(0).dataElementId());

        service.updateRule(owner, element, audit, rule("1", "NOT_NULL", "非空校验（已更新）", "0"));
        assertEquals("0", service.rules(owner, element).get(0).status());
        // A relation of another element is out of reach.
        assertEquals(404, status(() -> service.updateRule(owner, other, audit, rule("1", "NOT_NULL", "越界", "1"))));
        assertEquals(404, status(() -> service.deleteRule(owner, other, audit)));

        service.deleteRule(owner, element, audit);
        assertEquals(1, service.rules(owner, element).size());
        assertEquals(404, status(() -> service.deleteRule(owner, element, audit)));
        // The removed rule code can be related again.
        service.addRule(owner, element, rule("1", "NOT_NULL", "重新登记", "1"));
        assertEquals(2, service.rules(owner, element).size());
    }

    @Test
    void anAssetRelationRecordsExactlyWhatTheDatasourceDomainAllowed() {
        when(datasources.discoverColumn(any(), anyLong(), anyLong(), anyString(), anyString())).thenReturn(
            new DatasourceService.DiscoveredColumn("订单库", "PostgreSQL", "orders", "amount", "numeric(10,2)"));
        long rel = service.addAsset(owner, element, asset(31L, "orders", "amount"));

        List<tech.wdata.modeling.ModelingModels.AssetRel> assets = service.assets(owner, element);
        assertEquals(1, assets.size());
        assertEquals(Long.toString(rel), assets.get(0).id());
        assertEquals("订单库", assets.get(0).datasourceName());
        assertEquals("PostgreSQL", assets.get(0).datasourceType());
        assertEquals("31", assets.get(0).datasourceId());
        assertEquals("orders", assets.get(0).tableName());
        assertEquals("amount", assets.get(0).columnName());
        assertEquals("numeric(10,2)", assets.get(0).columnType());
        assertEquals("备注", assets.get(0).remark());
        assertEquals(409, status(() -> service.addAsset(owner, element, asset(31L, "orders", "amount"))));

        // A refusal from the datasource domain (no project access, unknown datasource, unknown column) is
        // passed through unchanged and leaves nothing behind.
        doThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "数据源不存在或无权访问"))
            .when(datasources).discoverColumn(any(), anyLong(), anyLong(), anyString(), anyString());
        assertEquals(404, status(() -> service.addAsset(owner, element, asset(31L, "orders", "secret"))));
        doThrow(new ResponseStatusException(HttpStatus.FORBIDDEN, "没有操作权限"))
            .when(datasources).discoverColumn(any(), anyLong(), anyLong(), anyString(), anyString());
        assertEquals(403, status(() -> service.addAsset(owner, element, asset(99L, "orders", "id"))));
        assertEquals(1, service.assets(owner, element).size());

        assertEquals(404, status(() -> service.deleteAsset(owner, other, rel)));
        service.deleteAsset(owner, element, rel);
        assertEquals(0, service.assets(owner, element).size());
        assertEquals(404, status(() -> service.deleteAsset(owner, element, rel)));
        // A removed relation frees the column: relating it again succeeds once discovery allows it again.
        // Re-stubbing a method that already throws has to go through doReturn, or the stub fires inside when().
        doReturn(new DatasourceService.DiscoveredColumn("订单库", "PostgreSQL", "orders", "amount", "numeric(10,2)"))
            .when(datasources).discoverColumn(any(), anyLong(), anyLong(), anyString(), anyString());
        service.addAsset(owner, element, asset(31L, "orders", "amount"));
        assertEquals(1, service.assets(owner, element).size());
    }

    @Test
    void theDiscoverableListIsTheDatasourceDomainsAnswerForTheElementOwner() {
        when(datasources.discoverable(any(), anyLong())).thenReturn(List.of(
            new DatasourceService.Discoverable(31L, "订单库", "PostgreSQL", "wi18_target")));
        assertEquals(1, service.discoverable(owner, element, 7L).size());
        assertEquals(404, status(() -> service.discoverable(owner, element + 1000, 7L)));

        Principal reader = principal(11, tenant, Set.of("dp:dataElem:query"));
        assertEquals(0, service.assets(reader, element).size());
        assertEquals(403, status(() -> service.discoverable(reader, element, 7L)));
        Principal stranger = principal(11, tenant + 1, ELEMENT_PERMS);
        assertEquals(404, status(() -> service.discoverable(stranger, element, 7L)));
        assertEquals(404, status(() -> service.rules(stranger, element)));
        assertEquals(404, status(() -> service.addRule(stranger, element, rule("1", "X", "越权", "1"))));
        assertEquals(403, status(() -> service.addAsset(reader, element, asset(31L, "orders", "amount"))));
        assertEquals(403, status(() -> service.addRule(reader, element, rule("1", "X", "越权", "1"))));
    }

    private long element(String name, String engName, String type) {
        return jdbc.queryForObject("INSERT INTO dp_data_elem (tenant_id,name,eng_name,cat_code,type) VALUES "
            + "(:tenant,:name,:engName,'trade',:type) RETURNING id", new MapSqlParameterSource("tenant", tenant)
                .addValue("name", name).addValue("engName", engName).addValue("type", type), Long.class);
    }

    private static RuleRelInput rule(String type, String code, String name, String status) {
        return new RuleRelInput(type, code, name, status, "完整性", "规则的描述", "错误描述", "修复建议",
            "amount IS NOT NULL", "SQL", null);
    }

    private static AssetRelInput asset(long datasource, String table, String column) {
        return new AssetRelInput(7L, Long.toString(datasource), table, column, "备注");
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
