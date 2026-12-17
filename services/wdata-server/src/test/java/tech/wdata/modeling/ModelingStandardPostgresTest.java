package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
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
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.modeling.ModelingModels.DataElementInput;
import tech.wdata.modeling.ModelingModels.ElementRef;
import tech.wdata.modeling.ModelingModels.Standard;
import tech.wdata.modeling.ModelingModels.StandardInput;
import tech.wdata.modeling.ModelingModels.StandardQuery;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelingStandardPostgresTest {
    private static final Set<String> PERMS = Set.of("dp:document:list", "dp:document:query", "dp:document:add",
        "dp:document:edit", "dp:document:remove", "dp:dataElem:list", "dp:dataElem:query", "dp:dataElem:add",
        "dp:dataElem:edit");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private StandardService standards;
    private DataElementService elements;
    private Principal owner;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-modeling-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        standards = new StandardService(jdbc);
        elements = new DataElementService(jdbc, identity);
        owner = principal(11, tenant, PERMS);
        jdbc.update("INSERT INTO dm_category (tenant_id,code,name) VALUES (:tenant,'trade','交易')",
            new MapSqlParameterSource("tenant", tenant));
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource args = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        for (String table : List.of("dp_data_elem", "dp_document", "dm_category")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", args);
        }
    }

    @Test
    void listFiltersByKindCodeAndNameAndDefaultsToCodeOrder() {
        standard("GB 1", "基础", "1", "3");
        standard("GB 2", "安全", "1", "1");
        standard("JB/T 1", "机械", "2", "3");

        assertEquals(3, standards.list(owner, query(null, null, null, null)).total());
        List<Standard> national = standards.list(owner, query(null, null, "1", null)).list();
        assertEquals(2, national.size());
        assertEquals("基础", national.get(0).name());
        assertEquals("GB 2", national.get(1).code());
        assertEquals(1L, standards.list(owner, query("JB", null, null, null)).total());
        assertEquals("安全", standards.list(owner, query(null, "安", null, null)).list().get(0).name());
        assertEquals(2, standards.list(owner, query(null, null, null, "3")).total());
        assertEquals(1, standards.list(owner, query(null, null, null, null, 2, 2)).list().size());
        assertEquals(400, status(() -> standards.list(owner, query(null, null, "5", null))));
        assertEquals(400, status(() -> standards.list(owner, query(null, null, null, "7"))));
        assertEquals(400, status(() -> standards.list(owner, query(null, null, null, null, 1, 10, "name,asc"))));
        assertEquals(0, standards.list(principal(11, tenant + 1, PERMS), query(null, null, null, null)).total());
    }

    @Test
    void aCodeIdentifiesAStandardInsideTheTenant() {
        long id = standard("gb-1", "基础", "1", "3");
        Standard stored = standards.get(owner, id);
        // Codes are stored upper-cased so that two spellings cannot slip past the unique index.
        assertEquals("GB-1", stored.code());
        assertEquals(409, status(() -> standard("GB-1", "重复", "1", "3")));
        long other = standard("GB-2", "安全", "1", "3");
        assertEquals(409, status(() -> standards.update(owner, other, input(" gb-1 ", "安全", "1", "3"))));
        standards.update(owner, other, input("GB-2", "安全（修订）", "1", "4"));
        assertEquals("安全（修订）", standards.get(owner, other).name());
        assertEquals("4", standards.get(owner, other).status());
        assertEquals(404, status(() -> standards.update(owner, id + 1000, input("GB-9", "不存在", "1", "3"))));
        // Another tenant may register the same code.
        Principal stranger = principal(11, tenant + 1, PERMS);
        standards.create(stranger, input("GB-1", "别家的基础", "1", "3"));
        assertEquals(2, count("dp_document"));
    }

    @Test
    void datesAreStoredAsDatesAndTheCategoryMustBeKnown() {
        Standard full = standards.get(owner, standards.create(owner, new StandardInput("GB 1", "基础", "1", "3",
            "trade", "国家标准化管理委员会", "2024", "2024-01-31", "2024-08-01", null,
            "https://example.invalid/gb1.pdf", "gb1.pdf", "描述", "备注")));
        assertEquals("2024-01-31", full.releaseDate());
        assertEquals("2024-08-01", full.implementationDate());
        assertNull(full.abolitionDate());
        assertEquals("交易", full.categoryName());
        assertEquals("国家标准化管理委员会", full.issuingAgency());
        assertEquals("gb1.pdf", full.fileName());

        assertEquals(400, status(() -> standards.create(owner, new StandardInput("GB 2", "坏日期", "1", "3",
            null, null, null, "2024-13-01", null, null, null, null, null, null))));
        assertEquals(400, status(() -> standards.create(owner, new StandardInput("GB 3", "缺类目", "1", "3",
            "missing", null, null, null, null, null, null, null, null, null))));
        assertEquals(1, count("dp_document"));
        assertEquals(404, status(() -> standards.get(owner, 424242L)));
    }

    @Test
    void dataElementsReferToAStandardAndTheStandardListsThem() {
        long standardId = standard("GB 1", "基础", "1", "3");
        long other = standard("GB 2", "安全", "1", "3");

        long element = elements.create(owner, new DataElementInput("性别", "gender", "trade", "1", null, null,
            null, null, null, Long.toString(standardId)));
        assertEquals(Long.toString(standardId), elements.get(owner, element).documentId());
        assertEquals(400, status(() -> elements.create(owner, new DataElementInput("坏引用", "bad", "trade", "1",
            null, null, null, null, null, "424242"))));
        assertEquals(1, count("dp_data_elem"));

        List<ElementRef> refs = standards.elements(owner, standardId);
        assertEquals(1, refs.size());
        assertEquals("性别", refs.get(0).name());
        assertEquals("gender", refs.get(0).engName());
        assertEquals("1", refs.get(0).type());
        assertEquals(0, standards.elements(owner, other).size());
        assertEquals(404, status(() -> standards.elements(owner, standardId + 1000)));

        // Switching and clearing the reference both work; keeping it does not look the standard up again.
        elements.update(owner, element, new DataElementInput("性别", "gender", "trade", "1", null, null, null,
            null, null, Long.toString(other)));
        assertEquals(Long.toString(other), elements.get(owner, element).documentId());
        elements.update(owner, element, new DataElementInput("性别", "gender", "trade", "1", null, null, null,
            null, null, null));
        assertNull(elements.get(owner, element).documentId());
        assertEquals(0, standards.elements(owner, standardId).size());
        assertEquals(0, standards.elements(owner, other).size());

        assertEquals("性别", elements.get(owner, element).name());
    }

    @Test
    void permissionsGateEveryStandardEndpoint() {
        long id = standard("GB 1", "基础", "1", "3");
        Principal editor = principal(11, tenant, Set.of("dp:document:add", "dp:document:edit"));
        assertEquals(403, status(() -> standards.list(editor, query(null, null, null, null))));
        assertEquals(403, status(() -> standards.get(editor, id)));
        assertEquals(403, status(() -> standards.elements(editor, id)));
        Principal reader = principal(11, tenant, Set.of("dp:document:query"));
        assertEquals("基础", standards.get(reader, id).name());
        assertEquals(0, standards.elements(reader, id).size());
        assertEquals(403, status(() -> standards.create(reader, input("GB 2", "越权", "1", "3"))));
        assertEquals(403, status(() -> standards.update(reader, id, input("GB 1", "改名", "1", "3"))));
        Principal stranger = principal(11, tenant + 1, PERMS);
        assertEquals(404, status(() -> standards.get(stranger, id)));
        assertEquals(404, status(() -> standards.elements(stranger, id)));
        assertEquals(404, status(() -> standards.update(stranger, id, input("GB 1", "越权", "1", "3"))));
        assertEquals("基础", standards.get(owner, id).name());
    }

    private long standard(String code, String name, String type, String status) {
        return standards.create(owner, input(code, name, type, status));
    }

    private static StandardInput input(String code, String name, String type, String status) {
        return new StandardInput(code, name, type, status, null, null, null, null, null, null, null, null, null,
            null);
    }

    private static StandardQuery query(String code, String name, String type, String status) {
        return new StandardQuery(code, name, type, status, 1, 10, null);
    }

    private static StandardQuery query(String code, String name, String type, String status, int page, int size) {
        return new StandardQuery(code, name, type, status, page, size, null);
    }

    private static StandardQuery query(String code, String name, String type, String status, int page, int size,
        String sort) {
        return new StandardQuery(code, name, type, status, page, size, sort);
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
