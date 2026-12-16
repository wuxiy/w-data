package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceModels.Datasource;
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.project.ApiExceptionHandler;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectModels.RoleInput;
import tech.wdata.project.ProjectRoleService;
import tech.wdata.project.ProjectService;
import tech.wdata.scheduler.JdbcSchedulerProjectLinks;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

/**
 * WI51 form contract: duplicate pre-checks with distinct causes, controller envelope, permissions
 * and fixed connector messages for create, update and POST /test.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class DatasourceFormContractPostgresTest {
    private static final String PASSWORD = "synthetic-test-password-42";
    private static final String CONNECTOR_BUSY = "数据源连接繁忙，请稍后重试";
    private static final String CONNECTOR_FAILED = "数据源连接或元数据读取失败";
    private static final Set<String> PLATFORM = Set.of(
        "att:project:add", "att:project:query", "att:project:remove",
        "att:project:project:add", "att:projectUserRel:edit", "att:project:role:list",
        "att:project:role:add", "da:dataSource:list", "da:dataSource:query", "da:dataSource:add",
        "da:dataSource:edit", "da:dataSource:remove", "da:dataSource:test", "da:dataSource:assign");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private ProjectService projects;
    private ProjectRoleService roles;
    private DatasourceService service;
    private PgDatasourceConnector connector;
    private DorisDatasourceConnector doris;
    private Principal owner;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-datasource-form-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        SchedulerProjectLinks links = new JdbcSchedulerProjectLinks(jdbc);
        ProjectAccess access = new ProjectAccess(jdbc, links);
        tech.wdata.security.IdentityClient identity = mock(tech.wdata.security.IdentityClient.class);
        roles = new ProjectRoleService(jdbc, access, identity);
        projects = new ProjectService(jdbc, identity, access, roles, links);
        DatasourceSecrets secrets = new DatasourceSecrets(Base64.getEncoder().encodeToString(
            "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8)));
        connector = mock(PgDatasourceConnector.class);
        doris = mock(DorisDatasourceConnector.class);
        service = new DatasourceService(jdbc, transactions, access, secrets, connector, doris);
        owner = principal(11, tenant, PLATFORM);
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource args = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        // The test owns these two randomly chosen tenants; no other tenant is touched.
        jdbc.update("DELETE FROM da_datasource WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM att_project_user_rel WHERE tenant_id IN (:tenants)", args);
        jdbc.update("DELETE FROM att_project WHERE tenant_id IN (:tenants)", args);
    }

    @Test
    void createRejectsDuplicateNameAndConnectionWithDistinctMessagesForPgAndDoris() {
        service.create(owner, sample(null, "同名甲", PASSWORD, "0"));
        Input sameName = target(sample(null, "同名甲", PASSWORD, "0"), "other.example", 5432, "reader",
            PASSWORD, "require");
        assertEquals("已存在同名数据源，请修改名称", reason(() -> service.create(owner, sameName)));
        Input sameConnection = target(sample(null, "同名乙", PASSWORD, "0"), "DB.EXAMPLE", 5432, "reader",
            PASSWORD, "require");
        assertEquals("已存在相同连接信息的数据源", reason(() -> service.create(owner, sameConnection)));
        Input both = target(sample(null, "同名甲", PASSWORD, "0"), "DB.EXAMPLE", 5432, "reader",
            PASSWORD, "require");
        assertEquals("已存在同名数据源，请修改名称", reason(() -> service.create(owner, both)));

        service.create(owner, dorisSample("同名丙", PASSWORD, "0"));
        Input dorisName = target(dorisSample("同名丙", PASSWORD, "0"), "other-doris.example", 9030,
            "doris_reader", PASSWORD, "disable");
        assertEquals("已存在同名数据源，请修改名称", reason(() -> service.create(owner, dorisName)));
        Input dorisConnection = target(dorisSample("同名丁", PASSWORD, "0"), "DORIS.EXAMPLE", 9030,
            "doris_reader", PASSWORD, "disable");
        assertEquals("已存在相同连接信息的数据源", reason(() -> service.create(owner, dorisConnection)));

        Principal otherTenant = principal(11, tenant + 1, PLATFORM);
        assertDoesNotThrow(() -> service.create(otherTenant, sameConnection));
        assertDoesNotThrow(() -> service.create(otherTenant, dorisConnection));
        assertEquals(2L, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant"));
        assertEquals(2L, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:other"));
        verifyNoInteractions(connector, doris);
    }

    @Test
    void createAllowsConnectionWhenExactlyOneIndexKeyDiffers() {
        Input base = new Input(null, "键基准", "PostgreSQL", "key.example", 15432, "keydb", "keydb",
            "keyuser", PASSWORD, "require", "六个键的基准", null, "0", List.of());
        service.create(owner, base);
        List<Input> variants = List.of(
            new Input(null, "键类型", "Doris", "key.example", 15432, "keydb", "keydb", "keyuser",
                PASSWORD, "disable", "仅类型不同", null, "0", List.of()),
            new Input(null, "键主机", "PostgreSQL", "other.example", 15432, "keydb", "keydb", "keyuser",
                PASSWORD, "require", "仅主机不同", null, "0", List.of()),
            new Input(null, "键端口", "PostgreSQL", "key.example", 15433, "keydb", "keydb", "keyuser",
                PASSWORD, "require", "仅端口不同", null, "0", List.of()),
            new Input(null, "键库", "PostgreSQL", "key.example", 15432, "otherdb", "keydb", "keyuser",
                PASSWORD, "require", "仅库不同", null, "0", List.of()),
            new Input(null, "键命名空间", "PostgreSQL", "key.example", 15432, "keydb", "otherschema",
                "keyuser", PASSWORD, "require", "仅命名空间不同", null, "0", List.of()),
            new Input(null, "键账号", "PostgreSQL", "key.example", 15432, "keydb", "keydb", "otheruser",
                PASSWORD, "require", "仅账号不同", null, "0", List.of()));
        for (Input variant : variants) {
            assertDoesNotThrow(() -> service.create(owner, variant),
                "六键中只差一个键时不得报重复：" + variant.datasourceName());
        }
        assertEquals(7L, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant"));
        verifyNoInteractions(connector, doris);
    }

    @Test
    void updateRejectsAnotherRecordsNameAndConnectionButKeepsItsOwn() {
        service.create(owner, new Input(null, "改甲", "PostgreSQL", "alpha.example", 5432, "shared",
            "shared", "shareduser", PASSWORD, "require", "更新甲记录", null, "0", List.of()));
        String bId = service.create(owner, new Input(null, "改乙", "PostgreSQL", "beta.example", 5432,
            "shared", "shared", "shareduser", PASSWORD, "require", "更新乙记录", null, "0", List.of()));
        long b = Long.parseLong(bId);

        Input nameTaken = new Input(bId, "改甲", "PostgreSQL", "beta.example", 5432, "shared", "shared",
            "shareduser", null, "require", "更新乙记录", null, "0", List.of());
        assertEquals("已存在同名数据源，请修改名称", reason(() -> service.update(owner, b, nameTaken)));

        Input connectionTaken = new Input(bId, "改乙", "PostgreSQL", "alpha.example", 5432, "shared",
            "shared", "shareduser", PASSWORD, "require", "更新乙记录", null, "0", List.of());
        assertEquals("已存在相同连接信息的数据源", reason(() -> service.update(owner, b, connectionTaken)));

        Input keepOwn = new Input(bId, "改乙", "PostgreSQL", "beta.example", 5432, "shared", "shared",
            "shareduser", null, "require", "更新乙记录", null, "0", List.of());
        assertDoesNotThrow(() -> service.update(owner, b, keepOwn));
        Datasource kept = service.get(owner, b);
        assertEquals("改乙", kept.datasourceName());
        assertEquals("beta.example", kept.ip());
        verifyNoInteractions(connector);
    }

    @Test
    void concurrentInsertBetweenPrecheckAndWriteFallsBackToTheUniqueIndexMessage() {
        Input racing = sample(null, "并发兜底", PASSWORD, "1");
        doAnswer(invocation -> {
            jdbc.update("INSERT INTO da_datasource (tenant_id,datasource_name,datasource_type,"
                + "datasource_config,ip,port,description,valid_flag,create_by,creator_id,update_by,updater_id) "
                + "VALUES (:tenant,'并发兜底','PostgreSQL',jsonb_build_object('dbname','test_db',"
                + "'sid','public','username','reader','sslMode','require'),'db.example',5432,'并发写入',"
                + "'0','test-user',11,'test-user',11)", new MapSqlParameterSource("tenant", tenant));
            return null;
        }).when(connector).test(any(), anyString());
        // The pre-check sees an empty table; the conflicting row lands between the check and the
        // INSERT, so the fallback message of the unique index must win over the pre-check texts.
        assertEquals("数据源名称或连接配置已存在", reason(() -> service.create(owner, racing)));
        assertEquals(1L, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant"));
    }

    @Test
    void controllerWrapsInvalidInputEnvelopesCreateAndPermissionAndFixedConnectorMessages() throws Exception {
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new DatasourceController(service))
            .setControllerAdvice(new ApiExceptionHandler()).build();
        String invalid = "{\"datasourceType\":\"PostgreSQL\",\"ip\":\"db.example\",\"port\":5432,"
            + "\"database\":\"env_db\",\"schema\":\"public\",\"username\":\"reader\","
            + "\"password\":\"" + PASSWORD + "\",\"sslMode\":\"require\",\"description\":\"envelope\","
            + "\"validFlag\":\"0\",\"projectIds\":[]}";
        MvcResult invalidCreate = mvc.perform(post("/wdata/datasources")
                .requestAttr(IdentityFilter.PRINCIPAL, owner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(invalid))
            .andReturn();
        assertEnvelope(invalidCreate, 400, "表单字段无效，请检查后重试");
        MvcResult invalidUpdate = mvc.perform(put("/wdata/datasources/1")
                .requestAttr(IdentityFilter.PRINCIPAL, owner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(invalid))
            .andReturn();
        assertEnvelope(invalidUpdate, 400, "表单字段无效，请检查后重试");
        MvcResult invalidTest = mvc.perform(post("/wdata/datasources/test")
                .requestAttr(IdentityFilter.PRINCIPAL, owner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(invalid))
            .andReturn();
        assertEnvelope(invalidTest, 400, "表单字段无效，请检查后重试");

        String valid = "{\"datasourceName\":\"envelope-new\",\"datasourceType\":\"PostgreSQL\","
            + "\"ip\":\"db.example\",\"port\":5432,\"database\":\"env_db\",\"schema\":\"public\","
            + "\"username\":\"reader\",\"password\":\"" + PASSWORD + "\",\"sslMode\":\"require\","
            + "\"description\":\"envelope\",\"remark\":null,\"validFlag\":\"0\",\"projectIds\":[]}";
        MvcResult created = mvc.perform(post("/wdata/datasources")
                .requestAttr(IdentityFilter.PRINCIPAL, owner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(valid))
            .andReturn();
        assertEquals(200, created.getResponse().getStatus());
        String createdBody = created.getResponse().getContentAsString();
        assertTrue(createdBody.contains("\"success\":true"), createdBody);
        assertTrue(createdBody.contains("\"data\":{\"id\":\""), createdBody);
        assertFalse(createdBody.contains(PASSWORD), createdBody);

        Set<String> withoutAdd = new HashSet<>(PLATFORM);
        withoutAdd.remove("da:dataSource:add");
        MvcResult deniedCreate = mvc.perform(post("/wdata/datasources")
                .requestAttr(IdentityFilter.PRINCIPAL, principal(22, tenant, withoutAdd))
                .contentType(MediaType.APPLICATION_JSON)
                .content(valid))
            .andReturn();
        assertEquals(403, deniedCreate.getResponse().getStatus());
        assertTrue(deniedCreate.getResponse().getContentAsString().contains("没有操作权限"));
        Set<String> withoutEdit = new HashSet<>(PLATFORM);
        withoutEdit.remove("da:dataSource:edit");
        MvcResult deniedUpdate = mvc.perform(put("/wdata/datasources/1")
                .requestAttr(IdentityFilter.PRINCIPAL, principal(22, tenant, withoutEdit))
                .contentType(MediaType.APPLICATION_JSON)
                .content(valid))
            .andReturn();
        assertEquals(403, deniedUpdate.getResponse().getStatus());
        assertTrue(deniedUpdate.getResponse().getContentAsString().contains("没有操作权限"));

        doThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, CONNECTOR_FAILED))
            .when(connector).test(any(), anyString());
        MvcResult failed = mvc.perform(post("/wdata/datasources/test")
                .requestAttr(IdentityFilter.PRINCIPAL, owner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(valid))
            .andReturn();
        assertEquals(502, failed.getResponse().getStatus());
        String failedBody = failed.getResponse().getContentAsString();
        assertTrue(failedBody.contains(CONNECTOR_FAILED), failedBody);
        assertFalse(failedBody.contains("FATAL"), failedBody);
        assertFalse(failedBody.contains("jdbc:"), failedBody);

        reset(connector);
        doThrow(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, CONNECTOR_BUSY))
            .when(connector).test(any(), anyString());
        MvcResult busy = mvc.perform(post("/wdata/datasources/test")
                .requestAttr(IdentityFilter.PRINCIPAL, owner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(valid))
            .andReturn();
        assertEquals(503, busy.getResponse().getStatus());
        assertTrue(busy.getResponse().getContentAsString().contains(CONNECTOR_BUSY));

        assertEquals(1L, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant"));
    }

    @Test
    void testEndpointRequiresAddOrEditAndAPasswordForNewSources() {
        Set<String> withoutAdd = new HashSet<>(PLATFORM);
        withoutAdd.remove("da:dataSource:add");
        assertEquals(403, status(() -> service.test(principal(22, tenant, withoutAdd),
            sample(null, "test无编号", PASSWORD, "0"))));
        verifyNoInteractions(connector);

        ResponseStatusException missing = assertThrows(ResponseStatusException.class,
            () -> service.test(owner, sample(null, "test缺密码", null, "0")));
        assertEquals(400, missing.getStatusCode().value());
        assertEquals("请输入数据源密码", missing.getReason());
        verifyNoInteractions(connector);

        String id = service.create(owner, sample(null, "test有编号", PASSWORD, "0"));
        Set<String> withoutEdit = new HashSet<>(PLATFORM);
        withoutEdit.remove("da:dataSource:edit");
        assertEquals(403, status(() -> service.test(principal(22, tenant, withoutEdit),
            sample(id, "test有编号", null, "0"))));
        verifyNoInteractions(connector);
    }

    @Test
    void getExposesHasPasswordFalseAndFiltersProjectsWithoutQueryGrant() {
        long project = createProject(owner);
        String id = service.create(owner, sample(null, "详情过滤", PASSWORD, "0", Long.toString(project)));
        long source = Long.parseLong(id);
        assertTrue(service.get(owner, source).hasPassword());
        assertEquals(List.of(Long.toString(project)), service.get(owner, source).projectIds());

        inTx(() -> projects.addMember(owner, project, 22));
        long role = Long.parseLong(inTxResult(() -> roles.create(owner, project,
            new RoleInput("详情无查询", "detail_no_query", 2, "0", null, List.of("att:project:query")))));
        inTx(() -> roles.assign(owner, project, 22, List.of(Long.toString(role))));
        Principal member = principal(22, tenant, PLATFORM);
        assertEquals(List.of(), service.get(member, source).projectIds());
        assertTrue(service.get(member, source).hasPassword());

        jdbc.update("DELETE FROM wdata_datasource_secret WHERE tenant_id=:tenant AND datasource_id=:id",
            new MapSqlParameterSource("tenant", tenant).addValue("id", source));
        assertFalse(service.get(owner, source).hasPassword());
        assertFalse(service.get(member, source).hasPassword());
        verifyNoInteractions(connector, doris);
    }

    @Test
    void projectAssignmentValidationRejectsOverflowDuplicatesAndInvalidIds() {
        ResponseStatusException overflow = assertThrows(ResponseStatusException.class,
            () -> service.create(owner, new Input(null, "分配超限", "PostgreSQL", "db.example", 5432,
                "test_db", "public", "reader", PASSWORD, "require", "隔离数据源", null, "0",
                Collections.nCopies(101, "9"))));
        assertEquals(400, overflow.getStatusCode().value());
        assertEquals("项目分配无效", overflow.getReason());
        ResponseStatusException duplicated = assertThrows(ResponseStatusException.class,
            () -> service.create(owner, new Input(null, "分配重复", "PostgreSQL", "db.example", 5432,
                "test_db", "public", "reader", PASSWORD, "require", "隔离数据源", null, "0",
                List.of("123", "123"))));
        assertEquals(400, duplicated.getStatusCode().value());
        assertEquals("项目不能重复分配", duplicated.getReason());
        ResponseStatusException invalid = assertThrows(ResponseStatusException.class,
            () -> service.create(owner, new Input(null, "分配非法", "PostgreSQL", "db.example", 5432,
                "test_db", "public", "reader", PASSWORD, "require", "隔离数据源", null, "0",
                List.of("abc"))));
        assertEquals(400, invalid.getStatusCode().value());
        assertEquals("编号无效", invalid.getReason());
        assertEquals(0L, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant"));
        verifyNoInteractions(connector);
    }

    private static void assertEnvelope(MvcResult result, int expectedStatus, String expectedMessage)
        throws Exception {
        assertEquals(expectedStatus, result.getResponse().getStatus());
        String body = result.getResponse().getContentAsString();
        assertTrue(body.contains("\"success\":false"), body);
        assertTrue(body.contains("\"code\":\"" + expectedStatus + "\""), body);
        assertTrue(body.contains(expectedMessage), body);
    }

    private long createProject(Principal principal) {
        return Long.parseLong(inTxResult(() -> projects.create(principal,
            new ProjectInput("数据源契约测试", Long.toString(principal.userId()), null, "1", null))));
    }

    private long count(String query) {
        Long value = jdbc.queryForObject(query,
            new MapSqlParameterSource("tenant", tenant).addValue("other", tenant + 1), Long.class);
        return value == null ? 0L : value;
    }

    private static Input sample(String id, String name, String password, String validFlag, String... projectIds) {
        List<String> ids = List.of(projectIds);
        return new Input(id, name, "PostgreSQL", "db.example", 5432, "test_db", "public", "reader",
            password, "require", "隔离数据源", null, validFlag, ids);
    }

    private static Input dorisSample(String name, String password, String validFlag) {
        return new Input(null, name, "Doris", "doris.example", 9030, "demo_db", "demo_db", "doris_reader",
            password, "disable", "隔离Doris数据源", null, validFlag, List.of());
    }

    private static Input target(Input original, String host, int port, String username, String password,
        String sslMode) {
        return new Input(original.id(), original.datasourceName(), original.datasourceType(), host, port,
            original.database(), original.schema(), username, password, sslMode, original.description(),
            original.remark(), original.validFlag(), original.projectIds());
    }

    private static Principal principal(long user, long tenant, Set<String> permissions) {
        return new Principal(user, tenant, "test-user", false, permissions, "Bearer test",
            Long.toString(tenant));
    }

    private <T> T inTxResult(Supplier<T> action) {
        return transactions.execute(status -> action.get());
    }

    private void inTx(Runnable action) {
        transactions.executeWithoutResult(status -> action.run());
    }

    private static int status(Runnable action) {
        return assertThrows(ResponseStatusException.class, action::run).getStatusCode().value();
    }

    private static String reason(Runnable action) {
        return assertThrows(ResponseStatusException.class, action::run).getReason();
    }
}
