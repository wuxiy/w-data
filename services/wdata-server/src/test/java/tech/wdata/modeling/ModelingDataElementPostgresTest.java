package tech.wdata.modeling;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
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
import tech.wdata.modeling.ModelingModels.CodeInput;
import tech.wdata.modeling.ModelingModels.CodeMapInput;
import tech.wdata.modeling.ModelingModels.DataElement;
import tech.wdata.modeling.ModelingModels.DataElementInput;
import tech.wdata.modeling.ModelingModels.DataElementQuery;
import tech.wdata.modeling.ModelingModels.StatusInput;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class ModelingDataElementPostgresTest {
    private static final Set<String> ELEMENT_PERMS = Set.of("dp:dataElem:list", "dp:dataElem:query",
        "dp:dataElem:add", "dp:dataElem:edit", "dp:dataElem:remove");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private DataElementService elements;
    private DataElementCodeService codes;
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
        elements = new DataElementService(jdbc, identity);
        codes = new DataElementCodeService(jdbc);
        owner = principal(11, tenant, ELEMENT_PERMS);
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource args = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        jdbc.update("DELETE FROM dp_code_map WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM dp_data_elem_code WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM dp_data_elem WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM dm_category WHERE tenant_id IN (:tenants)", args);
    }

    @Test
    void listFiltersByTypeCategoryAndStatusAndCarriesTheCategoryName() {
        category("trade", "交易", "1");
        long gender = create("性别", "gender", "trade", "1", "VARCHAR");
        create("性别代码", "gender_code", "trade", "2", null);
        create("停用的数据元", "disabled", "trade", "1", null, "0");

        DataElementQuery all = query(null, null, null, null, null);
        assertEquals(3, elements.list(owner, all).total());
        assertEquals(2, elements.list(owner, query(null, null, "1", null, null)).total());
        List<DataElement> codeTables = elements.list(owner, query(null, null, "2", null, null)).list();
        assertEquals(1, codeTables.size());
        assertEquals("交易", codeTables.get(0).categoryName());
        assertEquals("trade", codeTables.get(0).catCode());
        assertEquals(2, elements.list(owner, query(null, null, null, "trade", "1")).total());
        assertEquals(1, elements.list(owner, query(null, null, null, null, "0")).total());
        assertEquals(2, elements.list(owner, query("性别", null, null, null, null)).total());
        assertEquals("gender", elements.list(owner,
            new DataElementQuery("性别", null, null, null, null, 1, 10, "id,asc")).list().get(0).engName());
        assertEquals("VARCHAR", elements.get(owner, gender).columnType());
        assertEquals(400, status(() -> elements.list(owner, query(null, null, "3", null, null))));
        assertEquals(400, status(() -> elements.list(owner, query(null, null, null, null, "2"))));
        assertEquals(400, status(() -> elements.list(owner, query(null, null, null, null, null, 0))));
    }

    @Test
    void typeIsImmutableAndTheCategoryMustExistAndBeEnabled() {
        category("trade", "交易", "1");
        category("old", "旧类目", "0");
        long id = create("性别", "gender", "trade", "1", "varchar");

        assertEquals(400, status(() -> create("缺类目", "nocat", "missing", "1", null)));
        assertEquals(400, status(() -> create("停用类目", "oldcat", "old", "1", null)));
        assertEquals(400, status(() -> create("坏类型", "badtype", "trade", "1", "NOSUCH")));
        assertEquals(1, count("dp_data_elem"));

        assertEquals(409, status(() -> elements.update(owner, id, input("性别", "gender", "trade", "2", null))));
        assertEquals(400, status(() -> elements.update(owner, id, input("性别", "gender", "old", "1", null))));
        assertEquals("1", elements.get(owner, id).type());
        assertEquals("trade", elements.get(owner, id).catCode());

        // Disabling the category afterwards does not lock the element's other fields.
        jdbc.update("UPDATE dm_category SET valid_flag='0' WHERE tenant_id=:tenant AND code='trade'",
            new MapSqlParameterSource("tenant", tenant));
        elements.update(owner, id, input("性别", "gender", "trade", "1", "CHAR"));
        assertEquals("性别", elements.get(owner, id).name());
        assertEquals("CHAR", elements.get(owner, id).columnType());
        assertEquals("trade", elements.get(owner, id).catCode());
    }

    @Test
    void onlyCodeTablesHaveADictionaryAndCodeValuesAreUniqueInsideIt() {
        category("trade", "交易", "1");
        long plain = create("性别", "gender", "trade", "1", null);
        long table = create("性别代码", "gender_code", "trade", "2", null);

        assertEquals(400, status(() -> codes.codes(owner, plain)));
        assertEquals(400, status(() -> codes.addCode(owner, plain, code("1", "男"))));
        assertEquals(404, status(() -> codes.codes(owner, table + 1000)));

        codes.addCode(owner, table, code("2", "女"));
        codes.addCode(owner, table, code("1", "男"));
        assertEquals(409, status(() -> codes.addCode(owner, table, code("1", "重复"))));
        List<tech.wdata.modeling.ModelingModels.CodeRow> rows = codes.codes(owner, table);
        assertEquals(2, rows.size());
        assertEquals("1", rows.get(0).codeValue());
        assertEquals("男", rows.get(0).codeName());
        assertEquals("2", rows.get(1).codeValue());
        assertEquals(Long.toString(table), rows.get(0).dataElementId());
    }

    @Test
    void aCodeValueAMappingUsesCanOnlyBeRenamed() {
        long table = codeTable();
        long code = codes.addCode(owner, table, code("1", "男"));
        long map = codes.addMap(owner, table, map("M", "1"));

        assertEquals(409, status(() -> codes.updateCode(owner, table, code, code("01", "男"))));
        assertEquals(409, status(() -> codes.deleteCode(owner, table, code)));
        codes.updateCode(owner, table, code, code("1", "男性"));
        assertEquals("男性", codes.codes(owner, table).get(0).codeName());

        codes.deleteMap(owner, table, map);
        assertEquals(0, codes.maps(owner, table).size());
        codes.deleteCode(owner, table, code);
        assertEquals(0, codes.codes(owner, table).size());
        // A removed code value is gone for the service: reading, updating and deleting all report 404.
        assertEquals(404, status(() -> codes.updateCode(owner, table, code, code("1", "又回来"))));
        assertEquals(404, status(() -> codes.deleteMap(owner, table, map)));
        // ... and its value can be used again by a new row.
        long again = codes.addCode(owner, table, code("1", "男"));
        assertEquals("男", codes.codes(owner, table).get(0).codeName());
        assertEquals(404, status(() -> codes.deleteCode(owner, table + 1000, again)));
    }

    @Test
    void mappingsNeedADictionaryEntryAndUniqueOriginalValues() {
        long table = codeTable();
        assertEquals(400, status(() -> codes.addMap(owner, table, map("M", "1"))));
        long one = codes.addCode(owner, table, code("1", "男"));
        codes.addCode(owner, table, code("2", "女"));

        long male = codes.addMap(owner, table, map("M", "1"));
        long female = codes.addMap(owner, table, map("F", "2"));
        assertEquals(409, status(() -> codes.addMap(owner, table, map("M", "2"))));

        List<tech.wdata.modeling.ModelingModels.CodeMap> maps = codes.maps(owner, table);
        assertEquals(2, maps.size());
        assertEquals("M", maps.get(0).originalValue());
        assertEquals("1", maps.get(0).codeValue());
        // The code name is read from the dictionary row, not stored on the mapping.
        assertEquals("男", maps.get(0).codeName());
        assertEquals("女", maps.get(1).codeName());

        codes.updateCode(owner, table, one, code("1", "男性"));
        assertEquals("男性", codes.maps(owner, table).get(0).codeName());

        assertEquals(409, status(() -> codes.updateMap(owner, table, female, map("M", "2"))));
        assertEquals(400, status(() -> codes.updateMap(owner, table, female, map("F", "9"))));
        codes.updateMap(owner, table, female, map("W", "2"));
        assertEquals("W", codes.maps(owner, table).get(1).originalValue());
        assertEquals(404, status(() -> codes.updateMap(owner, table, female + 1000, map("W", "2"))));
    }

    @Test
    void otherTenantsRowsAreInvisibleAndPermissionsGateEveryEndpoint() {
        long table = codeTable();
        Principal stranger = principal(11, tenant + 1, ELEMENT_PERMS);
        assertEquals(0, elements.list(stranger, query(null, null, null, null, null)).total());
        assertEquals(404, status(() -> elements.get(stranger, table)));
        assertEquals(404, status(() -> codes.codes(stranger, table)));

        Principal reader = principal(11, tenant, Set.of("dp:dataElem:query"));
        assertEquals(403, status(() -> elements.list(reader, query(null, null, null, null, null))));
        assertEquals("性别代码", elements.get(reader, table).name());
        assertEquals(0, codes.codes(reader, table).size());
        assertEquals(0, codes.maps(reader, table).size());
        assertEquals(403, status(() -> codes.addCode(reader, table, code("1", "男"))));
        assertEquals(403, status(() -> codes.addMap(reader, table, map("M", "1"))));
        assertEquals(403, status(() -> elements.update(reader, table, input("改名", "renamed", "trade", "2", null))));
        assertEquals(403, status(() -> elements.changeStatus(reader, table, new StatusInput("0"))));
        assertEquals(403, status(() -> create(reader, "越权", "forbidden", "trade", "1", null)));
        assertEquals("性别代码", elements.get(owner, table).name());
    }

    @Test
    void anOwnerIsOptionalButVerifiedWhenGiven() {
        category("trade", "交易", "1");
        long free = elements.create(owner, new DataElementInput("无负责人", "free", "trade", "1", null, null,
            null, null, null, null));
        assertNull(elements.get(owner, free).ownerUserId());
        long owned = elements.create(owner, new DataElementInput("有负责人", "owned", "trade", "1", null, null,
            "11", null, null, null));
        assertEquals("11", elements.get(owner, owned).ownerUserId());

        when(identity.getUser(any(), eq(7777L))).thenThrow(
            new ResponseStatusException(HttpStatus.BAD_REQUEST, "用户不存在或已停用"));
        assertEquals(400, status(() -> transactions.execute(tx -> {
            elements.create(owner, new DataElementInput("缺负责人", "noowner", "trade", "1", null, null,
                "7777", null, null, null));
            return null;
        })));
        assertEquals(2, count("dp_data_elem"));
    }

    @Test
    void statusFollowsCreateAndUpdateAndSkipsNoOpWrites() {
        category("trade", "交易", "1");
        long id = create("停用建", "created_off", "trade", "1", null, "0");
        assertEquals("0", elements.get(owner, id).status());
        Object created = stampOf(id);
        elements.changeStatus(owner, id, new StatusInput("0"));
        assertEquals(created, stampOf(id));
        elements.update(owner, id, new DataElementInput("停用建", "created_off", "trade", "1", null, "1", null,
            null, null, null));
        assertEquals("1", elements.get(owner, id).status());
        elements.changeStatus(owner, id, new StatusInput("0"));
        assertEquals("0", elements.get(owner, id).status());
        assertEquals(404, status(() -> elements.changeStatus(owner, id + 1000, new StatusInput("1"))));
    }

    private long codeTable() {
        category("trade", "交易", "1");
        return create("性别代码", "gender_code", "trade", "2", null);
    }

    private long category(String code, String name, String validFlag) {
        return jdbc.queryForObject("INSERT INTO dm_category (tenant_id,code,name,valid_flag) "
            + "VALUES (:tenant,:code,:name,:valid) RETURNING id", new MapSqlParameterSource("tenant", tenant)
                .addValue("code", code).addValue("name", name).addValue("valid", validFlag), Long.class);
    }

    private long create(String name, String engName, String catCode, String type, String columnType) {
        return create(owner, name, engName, catCode, type, columnType);
    }

    private long create(String name, String engName, String catCode, String type, String columnType,
        String status) {
        return elements.create(owner, new DataElementInput(name, engName, catCode, type, columnType, status,
            "11", null, null, null));
    }

    private long create(Principal principal, String name, String engName, String catCode, String type,
        String columnType) {
        return elements.create(principal, input(name, engName, catCode, type, columnType));
    }

    private static DataElementInput input(String name, String engName, String catCode, String type,
        String columnType) {
        return new DataElementInput(name, engName, catCode, type, columnType, null, "11", null, null, null);
    }

    private static DataElementQuery query(String name, String engName, String type, String catCode,
        String status) {
        return new DataElementQuery(name, engName, type, catCode, status, 1, 10, null);
    }

    private static DataElementQuery query(String name, String engName, String type, String catCode,
        String status, int page) {
        return new DataElementQuery(name, engName, type, catCode, status, page, 10, null);
    }

    private static CodeInput code(String value, String name) {
        return new CodeInput(value, name, null);
    }

    private static CodeMapInput map(String original, String codeValue) {
        return new CodeMapInput(original, codeValue, null);
    }

    private Object stampOf(long id) {
        return jdbc.queryForObject("SELECT update_time FROM dp_data_elem WHERE tenant_id=:tenant AND id=:id",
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
