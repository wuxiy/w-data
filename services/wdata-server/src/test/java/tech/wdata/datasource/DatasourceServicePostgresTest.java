package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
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
import org.springframework.test.web.servlet.result.MockMvcResultMatchers;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceModels.Datasource;
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.datasource.DatasourceModels.ListQuery;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.datasource.PgDatasourceConnector.TableInfo;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.project.ApiExceptionHandler;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectModels.ProjectRole;
import tech.wdata.project.ProjectModels.RoleInput;
import tech.wdata.project.ProjectRoleService;
import tech.wdata.project.ProjectService;
import tech.wdata.scheduler.JdbcSchedulerProjectLinks;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;
import tech.wdata.security.IdentityFilter;

@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class DatasourceServicePostgresTest {
    private static final String PASSWORD = "synthetic-test-password-42";
    private static final String REPLACEMENT = "synthetic-new-password-84";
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
    private DatasourceSecrets secrets;
    private PgDatasourceConnector connector;
    private DorisDatasourceConnector doris;
    private Principal owner;
    private Principal member;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-datasource-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        SchedulerProjectLinks links = new JdbcSchedulerProjectLinks(jdbc);
        ProjectAccess access = new ProjectAccess(jdbc, links);
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        roles = new ProjectRoleService(jdbc, access, identity);
        projects = new ProjectService(jdbc, identity, access, roles, links);
        secrets = new DatasourceSecrets(Base64.getEncoder().encodeToString(
            "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8)));
        connector = mock(PgDatasourceConnector.class);
        doris = mock(DorisDatasourceConnector.class);
        service = new DatasourceService(jdbc, transactions, access, secrets, connector, doris);
        owner = principal(11, tenant, PLATFORM);
        member = principal(22, tenant, PLATFORM);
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
    void dorisTimeoutDoesNotPersistOrEnableSource() {
        DorisDatasourceConnector failure = mock(DorisDatasourceConnector.class);
        DatasourceService tested = new DatasourceService(jdbc, transactions,
            new ProjectAccess(jdbc, new JdbcSchedulerProjectLinks(jdbc)), secrets,
            connector, failure);
        doThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "数据源连接或元数据读取失败"))
            .when(failure).test(any(), anyString());
        Input enabled = new Input(null, "doris-timeout", "Doris", "db.example", 9030, "demo", "demo", "reader",
            PASSWORD, "disable", "synthetic", null, "1", List.of());
        assertEquals(502, status(() -> tested.create(owner, enabled)));
        assertEquals(0, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant"));
        Input disabled = new Input(null, "doris-timeout", "Doris", "db.example", 9030, "demo", "demo", "reader",
            PASSWORD, "disable", "synthetic", null, "0", List.of());
        String id = tested.create(owner, disabled);
        byte[] before = ciphertext(tenant, id);
        Input edit = new Input(id, "doris-timeout", "Doris", "db.example", 9030, "demo", "demo", "reader",
            null, "disable", "synthetic", null, "1", List.of());
        assertEquals(502, status(() -> tested.update(owner, Long.parseLong(id), edit)));
        assertEquals("0", tested.get(owner, Long.parseLong(id)).validFlag());
        assertArrayEquals(before, ciphertext(tenant, id));
    }

    @Test
    void typeFilterAndTypedUniquenessAreTenantScoped() {
        Input pg = new Input(null, "filter-pg", "PostgreSQL", "db.example", 5432, "same", "same", "reader",
            PASSWORD, "disable", "synthetic", null, "0", List.of());
        Input doris = new Input(null, "filter-doris", "Doris", "db.example", 5432, "same", "same", "reader",
            PASSWORD, "disable", "synthetic", null, "0", List.of());
        service.create(owner, pg);
        String id = service.create(owner, doris);
        assertEquals(1, service.list(owner, "filter", "Doris", 1, 1).total());
        assertEquals("Doris", service.list(owner, "filter", "Doris", 1, 1).list().get(0).datasourceType());
        assertEquals(0, service.list(owner, "filter", "Doris", 2, 1).list().size());
        assertEquals(1, service.list(owner, "filter", "PostgreSQL", 1, 20).total());
        assertEquals(0, service.list(owner, "missing", "Doris", 1, 20).total());
        assertEquals(0, service.list(principal(11, tenant + 1, PLATFORM), null, "Doris", 1, 20).total());
        assertEquals(400, status(() -> service.list(owner, null, "MySQL", 1, 20)));
        assertEquals(409, status(() -> service.create(owner, new Input(null, "duplicate", "Doris", "db.example",
            5432, "same", "same", "reader", PASSWORD, "disable", "synthetic", null, "0", List.of()))));
        assertEquals(400, status(() -> service.create(owner, new Input(null, "invalid", "Doris", "db.example",
            5432, "same", "other", "reader", PASSWORD, "disable", "synthetic", null, "0", List.of()))));
        assertEquals(409, status(() -> service.update(owner, Long.parseLong(id), new Input(id, "filter-doris",
            "PostgreSQL", "db.example", 5432, "same", "same", "reader", null, "disable", "synthetic", null,
            "0", List.of()))));
    }

    @Test
    void disabledCreateAndEditKeepThePasswordWriteOnlyAndEncrypted() {
        String id = service.create(owner, sample(null, "脱敏源", PASSWORD, "0"));
        Datasource created = service.get(owner, Long.parseLong(id));
        assertEquals("0", created.validFlag());
        assertTrue(created.hasPassword());
        assertFalse(created.toString().contains(PASSWORD));
        assertFalse(service.list(owner, null, 1, 20).list().toString().contains(PASSWORD));
        byte[] before = ciphertext(tenant, id);
        assertFalse(new String(before, StandardCharsets.ISO_8859_1).contains(PASSWORD));
        assertFalse(config(tenant, id).contains(PASSWORD));
        assertFalse(config(tenant, id).contains("password"));
        assertEquals(PASSWORD, secrets.decrypt(tenant, Long.parseLong(id), before));
        assertThrows(IllegalArgumentException.class,
            () -> secrets.decrypt(tenant + 1, Long.parseLong(id), before));

        service.update(owner, Long.parseLong(id), sample(id, "脱敏源改名", null, "0"));
        Datasource edited = service.get(owner, Long.parseLong(id));
        assertEquals("脱敏源改名", edited.datasourceName());
        assertEquals("0", edited.validFlag());
        assertArrayEquals(before, ciphertext(tenant, id));
        verify(connector, never()).test(any(), anyString());
    }

    @Test
    void missingEncryptionKeyRollsBackTheSourceInsert() {
        DatasourceService noKey = new DatasourceService(jdbc, transactions,
            new ProjectAccess(jdbc, new JdbcSchedulerProjectLinks(jdbc)),
            new DatasourceSecrets(""), connector);
        assertEquals(503, status(() -> noKey.create(owner, sample(null, "无密钥", PASSWORD, "0"))));
        assertEquals(0L, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant"));
        assertEquals(0L, count("SELECT count(*) FROM wdata_datasource_secret WHERE tenant_id=:tenant"));
    }

    @Test
    void changingConnectionTargetRequiresANewPassword() {
        String id = service.create(owner, sample(null, "连接目标", PASSWORD, "0"));
        long source = Long.parseLong(id);
        byte[] before = ciphertext(tenant, id);
        Input original = sample(id, "连接目标", null, "0");
        List<Input> changed = List.of(
            target(original, "another.example", 5432, "reader", null, "require"),
            target(original, "db.example", 5433, "reader", null, "require"),
            target(original, "db.example", 5432, "another_user", null, "require"),
            target(original, "db.example", 5432, "reader", null, "verify-full"));
        for (Input value : changed) assertEquals(400, status(() -> service.update(owner, source, value)));
        assertArrayEquals(before, ciphertext(tenant, id));
        assertEquals("db.example", service.get(owner, source).ip());

        service.update(owner, source, target(original, "another.example", 5432, "reader", REPLACEMENT, "require"));
        assertEquals("another.example", service.get(owner, source).ip());
        assertEquals(REPLACEMENT, secrets.decrypt(tenant, source, ciphertext(tenant, id)));
        assertFalse(Arrays.equals(before, ciphertext(tenant, id)));
        verify(connector, never()).test(any(), anyString());
    }

    @Test
    void crossTenantAndUnauthorizedProjectRequestsNeverReachTheConnector() {
        long ownProject = createProject(owner);
        long foreignProject = createProject(principal(11, tenant + 1, PLATFORM));
        addReader(ownProject);
        Input foreign = sample(null, "跨租户", PASSWORD, "1", foreignProject);
        assertEquals(404, status(() -> service.create(owner, foreign)));
        assertEquals(404, status(() -> service.test(owner, foreign)));
        assertEquals(403, status(() -> service.create(member, sample(null, "无分配权", PASSWORD, "1", ownProject))));
        assertEquals(403, status(() -> service.test(member, sample(null, "无分配权", PASSWORD, "1", ownProject))));
        verifyNoInteractions(connector);

        String id = service.create(owner, sample(null, "本租户", PASSWORD, "0", ownProject));
        assertEquals(404, status(() -> service.get(principal(11, tenant + 1, PLATFORM), Long.parseLong(id))));
        assertEquals(404, status(() -> service.update(owner, Long.parseLong(id),
            sample(id, "本租户", null, "1", ownProject, foreignProject))));
        verifyNoInteractions(connector);
    }

    @Test
    void projectAssignmentAndRevocationImmediatelyChangeMetadataAccess() {
        long first = createProject(owner);
        long second = createProject(owner);
        String id = service.create(owner, sample(null, "项目分配", PASSWORD, "1", first));
        long source = Long.parseLong(id);
        when(connector.schemas(any(), anyString())).thenReturn(List.of("public", "other"));
        assertEquals(List.of("public"), service.schemas(owner, first, source));
        assertEquals(404, status(() -> service.schemas(owner, second, source)));

        service.update(owner, source, sample(id, "项目分配", null, "1", second));
        assertEquals(404, status(() -> service.schemas(owner, first, source)));
        assertEquals(List.of("public"), service.schemas(owner, second, source));
        assertEquals(List.of(Long.toString(second)), service.get(owner, source).projectIds());

        service.update(owner, source, sample(id, "项目分配", null, "1", first));
        assertEquals(List.of("public"), service.schemas(owner, first, source));
        assertEquals(404, status(() -> service.schemas(owner, second, source)));
    }

    @Test
    void projectAndDatasourceDeletionRequireRemovingTheirAssociationFirst() {
        long project = createProject(owner);
        String id = service.create(owner, sample(null, "删除保护", PASSWORD, "0", project));
        long source = Long.parseLong(id);
        assertEquals(409, status(() -> service.delete(owner, source)));
        assertEquals(409, status(() -> inTx(() -> projects.delete(owner, project))));
        assertEquals("0", service.get(owner, source).validFlag());

        service.update(owner, source, sample(id, "删除保护", null, "0"));
        service.delete(owner, source);
        assertEquals(404, status(() -> service.get(owner, source)));
        assertEquals(0L, count("SELECT count(*) FROM wdata_datasource_secret WHERE tenant_id=:tenant"));
        assertDoesNotThrow(() -> inTx(() -> projects.delete(owner, project)));
    }

    @Test
    void projectAssociationIsRemovedRegardlessOfLegacyMarker() {
        long project = createProject(owner);
        String id = service.create(owner, sample(null, "带标记关联", PASSWORD, "0", project));
        long source = Long.parseLong(id);
        MapSqlParameterSource rel = new MapSqlParameterSource("tenant", tenant)
            .addValue("id", source).addValue("project", project);
        jdbc.update("UPDATE da_datasource_project_rel SET dpp_assigned='1' "
            + "WHERE tenant_id=:tenant AND datasource_id=:id AND project_id=:project", rel);

        assertDoesNotThrow(() -> service.update(owner, source, sample(id, "带标记关联改", null, "0")));
        assertTrue(service.get(owner, source).projectIds().isEmpty());
        Map<String, Object> stored = jdbc.queryForMap("SELECT valid_flag, dpp_assigned "
                + "FROM da_datasource_project_rel WHERE tenant_id=:tenant AND datasource_id=:id "
                + "AND project_id=:project", rel);
        assertEquals("0", stored.get("valid_flag"));
        assertEquals("1", stored.get("dpp_assigned"));

        assertDoesNotThrow(() -> service.update(owner, source, sample(id, "带标记关联改", null, "0", project)));
        assertEquals(List.of(Long.toString(project)), service.get(owner, source).projectIds());
        assertEquals("1", jdbc.queryForMap("SELECT valid_flag FROM da_datasource_project_rel "
                + "WHERE tenant_id=:tenant AND datasource_id=:id AND project_id=:project", rel).get("valid_flag"));
    }

    @Test
    void unassignedDatasourceCanOnlyBeChangedByItsCreatorOrSuperAdmin() {
        String id = service.create(owner, sample(null, "未分配", PASSWORD, "0"));
        long source = Long.parseLong(id);
        Principal other = principal(22, tenant, PLATFORM);
        assertEquals(403, status(() -> service.update(other, source, sample(id, "未分配", null, "0"))));
        assertEquals(403, status(() -> service.test(other, sample(id, "未分配", null, "0"))));
        assertEquals(403, status(() -> service.delete(other, source)));
        verifyNoInteractions(connector);

        Principal admin = new Principal(33, tenant, "test-admin", true, Set.of(), "Bearer test", Long.toString(tenant));
        assertDoesNotThrow(() -> service.delete(admin, source));
    }

    @Test
    void duplicatesAreRejectedWithinTenantButAllowedAcrossTenants() {
        service.create(owner, sample(null, "唯一名称", PASSWORD, "0"));
        Input sameName = target(sample(null, "唯一名称", PASSWORD, "0"),
            "different.example", 5432, "reader", PASSWORD, "require");
        assertEquals(409, status(() -> service.create(owner, sameName)));
        Input sameConnection = target(sample(null, "不同名称", PASSWORD, "0"),
            "DB.EXAMPLE", 5432, "reader", PASSWORD, "require");
        assertEquals(409, status(() -> service.create(owner, sameConnection)));
        Principal otherTenant = principal(11, tenant + 1, PLATFORM);
        assertDoesNotThrow(() -> service.create(otherTenant, sample(null, "唯一名称", PASSWORD, "0")));
        assertEquals(1L, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant"));
    }

    @Test
    void onlyPermissionAndSuccessfulConnectionCanEnableASource() {
        Set<String> withoutTest = new HashSet<>(PLATFORM);
        withoutTest.remove("da:dataSource:test");
        Principal noTest = principal(11, tenant, withoutTest);
        assertEquals(403, status(() -> service.create(noTest, sample(null, "无测试权限", PASSWORD, "1"))));
        verifyNoInteractions(connector);

        doThrow(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "模拟连接失败"))
            .when(connector).test(any(), anyString());
        assertEquals(503, status(() -> service.create(owner, sample(null, "连接失败", PASSWORD, "1"))));
        assertEquals(0L, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant"));
        reset(connector);

        String id = service.create(owner, sample(null, "启用验证", PASSWORD, "0"));
        long source = Long.parseLong(id);
        assertEquals(403, status(() -> service.update(noTest, source, sample(id, "启用验证", null, "1"))));
        verifyNoInteractions(connector);
        doThrow(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "模拟连接失败"))
            .when(connector).test(any(), anyString());
        assertEquals(503, status(() -> service.update(owner, source, sample(id, "启用验证", null, "1"))));
        assertEquals("0", service.get(owner, source).validFlag());
        reset(connector);
        service.update(owner, source, sample(id, "启用验证", null, "1"));
        assertEquals("1", service.get(owner, source).validFlag());
        verify(connector).test(any(), eq(PASSWORD));
    }

    @Test
    void projectAssignmentGrantIsRecheckedAfterAnUnsavedConnectionTest() {
        long project = createProject(owner);
        doAnswer(invocation -> {
            revokeProjectAssignmentPermission(project);
            return null;
        }).when(connector).test(any(), anyString());
        assertEquals(403, status(() -> service.test(owner, sample(null, "连接授权复核", PASSWORD, "0", project))));
        verify(connector).test(any(), eq(PASSWORD));
    }

    @Test
    void projectAssignmentGrantIsRecheckedBeforeSavingAfterConnection() {
        long project = createProject(owner);
        doAnswer(invocation -> {
            revokeProjectAssignmentPermission(project);
            return null;
        }).when(connector).test(any(), anyString());
        assertEquals(403, status(() -> service.create(owner, sample(null, "保存授权复核", PASSWORD, "1", project))));
        assertEquals(0L, count("SELECT count(*) FROM da_datasource WHERE tenant_id=:tenant"));
        assertEquals(0L, count("SELECT count(*) FROM wdata_datasource_secret WHERE tenant_id=:tenant"));
    }

    @Test
    void connectionResultCannotEnableASourceWhoseVersionChangedDuringTheTest() {
        String id = service.create(owner, sample(null, "连接版本", PASSWORD, "0"));
        long source = Long.parseLong(id);
        doAnswer(invocation -> {
            jdbc.update("UPDATE da_datasource SET version=version+1 WHERE tenant_id=:tenant AND id=:id",
                new MapSqlParameterSource("tenant", tenant).addValue("id", source));
            return null;
        }).when(connector).test(any(), anyString());
        assertEquals(409, status(() -> service.update(owner, source, sample(id, "连接版本", null, "1"))));
        assertEquals("0", service.get(owner, source).validFlag());
        assertEquals(PASSWORD, secrets.decrypt(tenant, source, ciphertext(tenant, id)));
    }

    @Test
    void metadataCannotEscapeAfterAssociationIsRemovedDuringRead() {
        long project = createProject(owner);
        long source = Long.parseLong(service.create(owner, sample(null, "关联复核", PASSWORD, "1", project)));
        when(connector.tables(any(), anyString(), eq("public"))).thenAnswer(invocation -> {
            jdbc.update("UPDATE da_datasource_project_rel SET valid_flag='0' WHERE tenant_id=:tenant "
                + "AND datasource_id=:id AND project_id=:project", new MapSqlParameterSource("tenant", tenant)
                .addValue("id", source).addValue("project", project));
            return List.of(new TableInfo("orders", "TABLE", null));
        });
        assertEquals(404, status(() -> service.tables(owner, project, source, "public")));
    }

    @Test
    void metadataIsLimitedToConfiguredSchemaAndRechecksRevokedProjectGrant() {
        long project = createProject(owner);
        String id = service.create(owner, sample(null, "元数据授权", PASSWORD, "1", project));
        long source = Long.parseLong(id);
        addMember(project);
        assertEquals(403, status(() -> service.schemas(member, project, source)));
        long role = grantReader(project);
        when(connector.schemas(any(), anyString())).thenReturn(List.of("public", "private"));
        assertEquals(List.of("public"), service.schemas(member, project, source));
        assertEquals(404, status(() -> service.tables(member, project, source, "private")));
        verify(connector, never()).tables(any(), anyString(), anyString());

        reset(connector);
        when(connector.tables(any(), anyString(), eq("public"))).thenAnswer(invocation -> {
            inTx(() -> roles.assign(owner, project, 22, List.of()));
            return List.of(new TableInfo("orders", "TABLE", "测试表"));
        });
        assertEquals(403, status(() -> service.tables(member, project, source, "public")));
        verify(connector).tables(any(), eq(PASSWORD), eq("public"));
        reset(connector);
        assertEquals(403, status(() -> service.schemas(member, project, source)));
        verifyNoInteractions(connector);
        inTx(() -> roles.assign(owner, project, 22, List.of(Long.toString(role))));
        when(connector.schemas(any(), anyString())).thenReturn(List.of("public", "private"));
        assertEquals(List.of("public"), service.schemas(member, project, source));
    }

    @Test
    void metadataResultsAreDiscardedIfDatasourceChangesDuringRead() {
        long project = createProject(owner);
        String id = service.create(owner, sample(null, "元数据版本", PASSWORD, "1", project));
        long source = Long.parseLong(id);
        when(connector.columns(any(), anyString(), eq("public"), eq("orders"))).thenAnswer(invocation -> {
            service.update(owner, source, sample(id, "元数据版本更新", null, "1", project));
            return List.of(new ColumnInfo("id", "BIGINT", 19, 0, false, "主键", true, 1, null));
        });
        assertEquals(409, status(() -> service.columns(owner, project, source, "public", "orders")));
        assertEquals("元数据版本更新", service.get(owner, source).datasourceName());
        assertEquals(404, status(() -> service.columns(owner, project, source, "private", "orders")));
    }

    @Test
    void changeStatusEnablesDisablesAndPreservesFieldsForPgAndDoris() {
        long project = createProject(owner);
        String pgId = service.create(owner, sample(null, "行内PG", PASSWORD, "0", project));
        long pg = Long.parseLong(pgId);
        byte[] pgSecretBefore = ciphertext(tenant, pgId);
        String pgConfigBefore = config(tenant, pgId);
        long pgVersionBefore = version(tenant, pgId);

        Set<String> withoutTest = new HashSet<>(PLATFORM);
        withoutTest.remove("da:dataSource:test");
        Principal noTest = principal(11, tenant, withoutTest);
        assertEquals(403, status(() -> service.changeStatus(noTest, pg, "1")));
        verifyNoInteractions(connector, doris);

        doThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "数据源连接或元数据读取失败"))
            .when(connector).test(any(), anyString());
        assertEquals(502, status(() -> service.changeStatus(owner, pg, "1")));
        assertEquals("0", service.get(owner, pg).validFlag());
        assertEquals(pgVersionBefore, version(tenant, pgId));
        reset(connector);

        service.changeStatus(owner, pg, "1");
        Datasource pgEnabled = service.get(owner, pg);
        assertEquals("1", pgEnabled.validFlag());
        assertEquals(pgVersionBefore + 1, version(tenant, pgId));
        verify(connector).test(any(), eq(PASSWORD));
        verifyNoInteractions(doris);
        assertEquals("行内PG", pgEnabled.datasourceName());
        assertEquals(pgConfigBefore, config(tenant, pgId));
        assertArrayEquals(pgSecretBefore, ciphertext(tenant, pgId));
        assertEquals(List.of(Long.toString(project)), pgEnabled.projectIds());

        reset(connector);
        service.changeStatus(owner, pg, "1");
        assertEquals("1", service.get(owner, pg).validFlag());
        assertEquals(pgVersionBefore + 1, version(tenant, pgId));
        verifyNoInteractions(connector, doris);

        service.changeStatus(owner, pg, "0");
        Datasource pgDisabled = service.get(owner, pg);
        assertEquals("0", pgDisabled.validFlag());
        assertEquals(pgVersionBefore + 2, version(tenant, pgId));
        verifyNoInteractions(connector, doris);
        assertEquals("行内PG", pgDisabled.datasourceName());
        assertEquals(pgConfigBefore, config(tenant, pgId));
        assertArrayEquals(pgSecretBefore, ciphertext(tenant, pgId));
        assertEquals(List.of(Long.toString(project)), pgDisabled.projectIds());

        service.changeStatus(owner, pg, "0");
        assertEquals(pgVersionBefore + 2, version(tenant, pgId));
        verifyNoInteractions(connector, doris);

        String dorisId = service.create(owner, dorisSample("行内Doris", PASSWORD, "0", project));
        long dorisSource = Long.parseLong(dorisId);
        byte[] dorisSecretBefore = ciphertext(tenant, dorisId);
        String dorisConfigBefore = config(tenant, dorisId);
        long dorisVersionBefore = version(tenant, dorisId);

        assertEquals(403, status(() -> service.changeStatus(noTest, dorisSource, "1")));
        verifyNoInteractions(connector, doris);

        doThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "数据源连接或元数据读取失败"))
            .when(doris).test(any(), anyString());
        assertEquals(502, status(() -> service.changeStatus(owner, dorisSource, "1")));
        assertEquals("0", service.get(owner, dorisSource).validFlag());
        assertEquals(dorisVersionBefore, version(tenant, dorisId));
        reset(doris);

        service.changeStatus(owner, dorisSource, "1");
        Datasource dorisEnabled = service.get(owner, dorisSource);
        assertEquals("1", dorisEnabled.validFlag());
        assertEquals(dorisVersionBefore + 1, version(tenant, dorisId));
        verify(doris).test(any(), eq(PASSWORD));
        verifyNoInteractions(connector);
        assertEquals("行内Doris", dorisEnabled.datasourceName());
        assertEquals(dorisConfigBefore, config(tenant, dorisId));
        assertArrayEquals(dorisSecretBefore, ciphertext(tenant, dorisId));
        assertEquals(List.of(Long.toString(project)), dorisEnabled.projectIds());

        reset(doris);
        service.changeStatus(owner, dorisSource, "0");
        Datasource dorisDisabled = service.get(owner, dorisSource);
        assertEquals("0", dorisDisabled.validFlag());
        assertEquals(dorisVersionBefore + 2, version(tenant, dorisId));
        verifyNoInteractions(connector, doris);
        assertEquals("行内Doris", dorisDisabled.datasourceName());
        assertEquals(dorisConfigBefore, config(tenant, dorisId));
        assertArrayEquals(dorisSecretBefore, ciphertext(tenant, dorisId));
        assertEquals(List.of(Long.toString(project)), dorisDisabled.projectIds());
    }

    @Test
    void changeStatusEnforcesOwnershipProjectScopeAndTenantIsolation() {
        String unassignedId = service.create(owner, sample(null, "未分配启停", PASSWORD, "1"));
        reset(connector);
        long unassigned = Long.parseLong(unassignedId);
        String unassignedDorisId = service.create(owner, dorisSample("未分配Doris", PASSWORD, "0"));
        long unassignedDoris = Long.parseLong(unassignedDorisId);
        Principal other = principal(22, tenant, PLATFORM);
        Principal otherTenant = principal(11, tenant + 1, PLATFORM);
        Principal superAdmin = new Principal(33, tenant, "test-admin", true, Set.of(), "Bearer test",
            Long.toString(tenant));

        assertEquals(403, status(() -> service.changeStatus(other, unassigned, "0")));
        assertEquals(403, status(() -> service.changeStatus(other, unassignedDoris, "1")));
        assertEquals(404, status(() -> service.changeStatus(otherTenant, unassigned, "0")));
        assertEquals(404, status(() -> service.changeStatus(otherTenant, unassignedDoris, "1")));
        verifyNoInteractions(connector, doris);

        service.changeStatus(superAdmin, unassigned, "0");
        assertEquals("0", service.get(owner, unassigned).validFlag());
        assertEquals(403, status(() -> service.changeStatus(other, unassigned, "1")));
        verifyNoInteractions(connector, doris);

        long project = createProject(owner);
        String pgId = service.create(owner, target(sample(null, "项目PG启停", PASSWORD, "0", project),
            "project-pg.example", 5432, "reader", PASSWORD, "require"));
        long pg = Long.parseLong(pgId);
        String dorisId = service.create(owner, target(dorisSample("项目Doris启停", PASSWORD, "0", project),
            "project-doris.example", 9030, "doris_reader", PASSWORD, "disable"));
        long dorisSource = Long.parseLong(dorisId);

        assertEquals(404, status(() -> service.changeStatus(member, pg, "1")));
        assertEquals(404, status(() -> service.changeStatus(member, dorisSource, "1")));
        assertEquals(404, status(() -> service.changeStatus(otherTenant, pg, "1")));
        verifyNoInteractions(connector, doris);

        addReader(project);
        assertEquals(403, status(() -> service.changeStatus(member, pg, "1")));
        assertEquals(403, status(() -> service.changeStatus(member, dorisSource, "1")));
        assertEquals("0", service.get(owner, pg).validFlag());
        assertEquals("0", service.get(owner, dorisSource).validFlag());
        verifyNoInteractions(connector, doris);
    }

    @Test
    void changeStatusRejectsConcurrentVersionChangeAndAdminRevocation() {
        long project = createProject(owner);
        String pgId = service.create(owner, sample(null, "并发版本PG", PASSWORD, "0", project));
        long pg = Long.parseLong(pgId);
        doAnswer(invocation -> {
            jdbc.update("UPDATE da_datasource SET version=version+1 WHERE tenant_id=:tenant AND id=:id",
                new MapSqlParameterSource("tenant", tenant).addValue("id", pg));
            return null;
        }).when(connector).test(any(), anyString());
        assertEquals(409, status(() -> service.changeStatus(owner, pg, "1")));
        assertEquals("0", service.get(owner, pg).validFlag());
        reset(connector);

        addMember(project);
        Principal superAdmin = new Principal(33, tenant, "test-admin", true, Set.of(), "Bearer test",
            Long.toString(tenant));
        String adminRoleId = roles.list(owner, project).stream().filter(ProjectRole::system)
            .findFirst().orElseThrow().id();
        inTx(() -> roles.assign(superAdmin, project, 22, List.of(adminRoleId)));
        String nonAdminRole = inTxResult(() -> roles.create(owner, project, new RoleInput(
            "数据源分配无管理", "source_assign_only", 3, "0", null,
            List.of("da:dataSource:query", "da:dataSource:assign"))));
        String dorisId = service.create(owner, dorisSample("并发撤权Doris", PASSWORD, "0", project));
        long dorisSource = Long.parseLong(dorisId);
        doAnswer(invocation -> {
            inTx(() -> roles.assign(superAdmin, project, 22, List.of(nonAdminRole)));
            return null;
        }).when(doris).test(any(), anyString());
        ResponseStatusException revoked = assertThrows(ResponseStatusException.class,
            () -> service.changeStatus(member, dorisSource, "1"));
        assertEquals(403, revoked.getStatusCode().value());
        assertEquals("需要关联项目的管理员权限", revoked.getReason());
        assertEquals("0", service.get(owner, dorisSource).validFlag());
    }

    @Test
    void changeStatusRejectsInvalidValidFlagViaControllerAndService() throws Exception {
        String id = service.create(owner, sample(null, "非法状态", PASSWORD, "0"));
        long source = Long.parseLong(id);
        long versionBefore = version(tenant, id);

        assertEquals(400, status(() -> service.changeStatus(owner, source, "2")));
        assertEquals(400, status(() -> service.changeStatus(owner, source, "")));
        assertEquals(400, status(() -> service.changeStatus(owner, source, null)));
        assertEquals("0", service.get(owner, source).validFlag());
        assertEquals(versionBefore, version(tenant, id));

        MockMvc mvc = MockMvcBuilders.standaloneSetup(new DatasourceController(service))
            .setControllerAdvice(new ApiExceptionHandler()).build();
        for (String body : List.of("{\"validFlag\":\"2\"}", "{\"validFlag\":\"\"}", "{}")) {
            mvc.perform(patch("/wdata/datasources/{id}/status", source)
                    .requestAttr(IdentityFilter.PRINCIPAL, owner)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body))
                .andExpect(MockMvcResultMatchers.status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.code").value("400"))
                .andExpect(jsonPath("$.msg").value("表单字段无效，请检查后重试"));
        }
        assertEquals("0", service.get(owner, source).validFlag());
        assertEquals(versionBefore, version(tenant, id));
        verifyNoInteractions(connector, doris);
    }

    @Test
    void listSortsByCreateTimeWithIdTieBreakAndCombinesWithFiltersAndPagination() throws Exception {
        String inputSecret = REPLACEMENT;
        String oldest = service.create(owner, target(sample(null, "sort-alpha", inputSecret, "0"),
            "sort-alpha.example", 5432, "reader", inputSecret, "require"));
        String tieEarly = service.create(owner, target(dorisSample("sort-beta", inputSecret, "0"),
            "sort-beta.example", 9030, "doris_reader", inputSecret, "disable"));
        String tieLate = service.create(owner, target(sample(null, "sort-gamma", inputSecret, "0"),
            "sort-gamma.example", 5432, "reader", inputSecret, "require"));
        String newest = service.create(owner, target(dorisSample("sort-delta", inputSecret, "0"),
            "sort-delta.example", 9030, "doris_reader", inputSecret, "disable"));
        String outside = service.create(owner, target(sample(null, "other-item", inputSecret, "0"),
            "sort-other.example", 5432, "reader", inputSecret, "require"));
        assertTrue(Long.parseLong(tieEarly) < Long.parseLong(tieLate));

        setCreateTime(oldest, Instant.parse("2026-01-01T00:00:00Z"));
        setCreateTime(tieEarly, Instant.parse("2026-01-02T00:00:00Z"));
        setCreateTime(tieLate, Instant.parse("2026-01-02T00:00:00Z"));
        setCreateTime(newest, Instant.parse("2026-01-03T00:00:00Z"));
        setCreateTime(outside, Instant.parse("2026-01-04T00:00:00Z"));

        List<String> descOrder = List.of(outside, newest, tieLate, tieEarly, oldest);
        List<String> ascOrder = List.of(oldest, tieEarly, tieLate, newest, outside);

        assertEquals(descOrder, ids(service.list(owner, null, 1, 10)));
        assertEquals(descOrder, ids(service.list(owner, null, null, 1, 10)));
        assertEquals(descOrder, ids(service.list(owner, null, null, 1, 10, null)));
        assertEquals(descOrder, ids(service.list(owner, null, null, 1, 10, "")));
        assertEquals(descOrder, ids(service.list(owner, null, null, 1, 10, "   ")));
        assertEquals(descOrder, ids(service.list(owner, null, null, 1, 10, "createTime,desc")));
        assertEquals(ascOrder, ids(service.list(owner, null, null, 1, 10, "createTime,asc")));

        MockMvc mvc = MockMvcBuilders.standaloneSetup(new DatasourceController(service))
            .setControllerAdvice(new ApiExceptionHandler()).build();
        mvc.perform(get("/wdata/datasources").requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isOk())
            .andExpect(jsonPath("$.data.total").value(5))
            .andExpect(jsonPath("$.data.list[0].id").value(outside))
            .andExpect(jsonPath("$.data.list[2].id").value(tieLate))
            .andExpect(jsonPath("$.data.list[3].id").value(tieEarly))
            .andExpect(jsonPath("$.data.list[4].id").value(oldest));
        mvc.perform(get("/wdata/datasources").param("sort", "createTime,asc")
                .requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isOk())
            .andExpect(jsonPath("$.data.total").value(5))
            .andExpect(jsonPath("$.data.list[0].id").value(oldest))
            .andExpect(jsonPath("$.data.list[1].id").value(tieEarly))
            .andExpect(jsonPath("$.data.list[2].id").value(tieLate))
            .andExpect(jsonPath("$.data.list[4].id").value(outside));

        var ascPage1 = service.list(owner, "sort", null, 1, 2, "createTime,asc");
        var ascPage2 = service.list(owner, "sort", null, 2, 2, "createTime,asc");
        assertEquals(4, ascPage1.total());
        assertEquals(List.of(oldest, tieEarly), ids(ascPage1));
        assertEquals(4, ascPage2.total());
        assertEquals(List.of(tieLate, newest), ids(ascPage2));

        var descPage1 = service.list(owner, "sort", null, 1, 2, "createTime,desc");
        var descPage2 = service.list(owner, "sort", null, 2, 2, "createTime,desc");
        assertEquals(4, descPage1.total());
        assertEquals(List.of(newest, tieLate), ids(descPage1));
        assertEquals(4, descPage2.total());
        assertEquals(List.of(tieEarly, oldest), ids(descPage2));

        var pgAsc = service.list(owner, "sort", "PostgreSQL", 1, 10, "createTime,asc");
        var pgDesc = service.list(owner, "sort", "PostgreSQL", 1, 10, "createTime,desc");
        assertEquals(2, pgAsc.total());
        assertEquals(List.of(oldest, tieLate), ids(pgAsc));
        assertEquals(2, pgDesc.total());
        assertEquals(List.of(tieLate, oldest), ids(pgDesc));

        var dorisPage1 = service.list(owner, "sort", "Doris", 1, 1, "createTime,asc");
        var dorisPage2 = service.list(owner, "sort", "Doris", 2, 1, "createTime,asc");
        assertEquals(2, dorisPage1.total());
        assertEquals(List.of(tieEarly), ids(dorisPage1));
        assertEquals(2, dorisPage2.total());
        assertEquals(List.of(newest), ids(dorisPage2));
    }

    @Test
    void listRejectsInvalidSortValuesViaServiceAndController() throws Exception {
        List<String> invalid = List.of(
            "create_time,desc",
            "update_time,desc",
            "createTime,up",
            "createTime",
            "createTime,",
            "id,asc,createTime,desc",
            "createTime,desc,id,desc",
            "createTime,asc;id,asc",
            " createTime,asc",
            "createTime,asc ",
            "createTime, asc",
            "createTime,ASC",
            "ID,asc",
            "updateTime,ASC",
            "CREATETIME,desc",
            "CreateTime,Desc",
            " createTime,ASC ");
        for (String value : invalid) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.list(owner, null, null, 1, 10, value));
            assertEquals(400, ex.getStatusCode().value(), "expected 400 for sort=" + value);
            assertEquals("分页或筛选条件无效", ex.getReason());
        }

        MockMvc mvc = MockMvcBuilders.standaloneSetup(new DatasourceController(service))
            .setControllerAdvice(new ApiExceptionHandler()).build();
        for (String value : invalid) {
            mvc.perform(get("/wdata/datasources").param("sort", value)
                    .requestAttr(IdentityFilter.PRINCIPAL, owner))
                .andExpect(MockMvcResultMatchers.status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.code").value("400"))
                .andExpect(jsonPath("$.msg").value("分页或筛选条件无效"));
        }
        mvc.perform(get("/wdata/datasources")
                .param("sort", "createTime,asc")
                .param("sort", "createTime,desc")
                .requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isBadRequest())
            .andExpect(jsonPath("$.success").value(false))
            .andExpect(jsonPath("$.code").value("400"))
            .andExpect(jsonPath("$.msg").value("分页或筛选条件无效"));
    }

    @Test
    void listFiltersByMultiTypeIpPortDescriptionCreateTimeIdsAndEnforcesIsolation() {
        String secret = REPLACEMENT;
        Set<String> withoutList = new HashSet<>(PLATFORM);
        withoutList.remove("da:dataSource:list");
        Principal noList = principal(11, tenant, withoutList);
        assertEquals(403, status(() -> service.list(noList,
            new ListQuery(null, null, null, null, null, null, null, 1, 10, null))));
        assertEquals(400, status(() -> service.list(owner, null)));

        Instant t1 = Instant.parse("2026-02-01T10:00:00.123456Z");
        Instant t2 = Instant.parse("2026-02-02T12:30:00Z");
        Instant t3 = Instant.parse("2026-02-03T18:00:00Z");

        String deletedPg = service.create(owner, new Input(null, "q50-del-pg", "PostgreSQL", "Alpha-Host.Example",
            5432, "del_db", "public", "reader", secret, "require", "  padded pg desc  ", null, "0", List.of()));
        service.delete(owner, Long.parseLong(deletedPg));
        setCreateTime(tenant, deletedPg, t1);

        String deletedDoris = service.create(owner, new Input(null, "q50-del-doris", "Doris", "Beta-Host.Example",
            9030, "del_doris", "del_doris", "doris_reader", secret, "disable", "doris exact desc", null, "0",
            List.of()));
        service.delete(owner, Long.parseLong(deletedDoris));
        setCreateTime(tenant, deletedDoris, t2);

        String pgOne = service.create(owner, new Input(null, "q50-pg-one", "PostgreSQL", "Alpha-Host.Example",
            5432, "pg_one", "public", "reader", secret, "require", "  padded pg desc  ", null, "0", List.of()));
        String dorisOne = service.create(owner, new Input(null, "q50-doris-one", "Doris", "Beta-Host.Example",
            9030, "doris_one", "doris_one", "doris_reader", secret, "disable", "doris exact desc", null, "0",
            List.of()));
        String pgTwo = service.create(owner, new Input(null, "q50-pg-two", "PostgreSQL", "gamma-host.example",
            5432, "pg_two", "public", "reader", secret, "require", "pg second desc", null, "0", List.of()));
        setCreateTime(tenant, pgOne, t1);
        setCreateTime(tenant, dorisOne, t2);
        setCreateTime(tenant, pgTwo, t3);

        Principal otherTenant = principal(11, tenant + 1, PLATFORM);
        String foreignPg = service.create(otherTenant, new Input(null, "q50-pg-one", "PostgreSQL",
            "Alpha-Host.Example", 5432, "pg_one", "public", "reader", secret, "require", "  padded pg desc  ", null,
            "0", List.of()));
        String foreignDoris = service.create(otherTenant, new Input(null, "q50-doris-one", "Doris",
            "Beta-Host.Example", 9030, "doris_one", "doris_one", "doris_reader", secret, "disable",
            "doris exact desc", null, "0", List.of()));
        setCreateTime(tenant + 1, foreignPg, t1);
        setCreateTime(tenant + 1, foreignDoris, t2);
        List<String> hidden = List.of(foreignPg, foreignDoris, deletedPg, deletedDoris);

        // datasourceType: empty ignored, single, multi-value, deduplicated, isolated
        assertEquals(List.of(pgTwo, dorisOne, pgOne), ids(service.list(owner,
            new ListQuery(null, "", null, null, null, null, null, 1, 10, null))));
        assertEquals(List.of(pgTwo, pgOne), ids(service.list(owner,
            new ListQuery(null, "PostgreSQL", null, null, null, null, null, 1, 10, null))));
        assertEquals(List.of(dorisOne), ids(service.list(owner,
            new ListQuery(null, "Doris", null, null, null, null, null, 1, 10, null))));
        assertEquals(List.of(pgTwo, dorisOne, pgOne), ids(service.list(owner,
            new ListQuery(null, "PostgreSQL,Doris", null, null, null, null, null, 1, 10, null))));
        assertEquals(List.of(pgTwo, dorisOne, pgOne), ids(service.list(owner,
            new ListQuery(null, "Doris,PostgreSQL", null, null, null, null, null, 1, 10, null))));
        assertEquals(List.of(pgTwo, dorisOne, pgOne), ids(service.list(owner,
            new ListQuery(null, "PostgreSQL,PostgreSQL,Doris,Doris", null, null, null, null, null, 1, 10, null))));
        // The foreign tenant holds same-named PG and Doris rows and this tenant holds soft-deleted PG and Doris rows.
        assertHidden(service.list(owner,
            new ListQuery(null, "PostgreSQL,Doris", null, null, null, null, null, 1, 100, null)), hidden);

        // ip: case-insensitive exact match (no trim), blank ignored, isolated
        assertEquals(List.of(pgOne), ids(service.list(owner,
            new ListQuery(null, null, "ALPHA-HOST.EXAMPLE", null, null, null, null, 1, 10, null))));
        assertEquals(List.of(dorisOne), ids(service.list(owner,
            new ListQuery(null, null, "beta-host.EXAMPLE", null, null, null, null, 1, 10, null))));
        assertEquals(List.of(), ids(service.list(owner,
            new ListQuery(null, null, " alpha-host.example ", null, null, null, null, 1, 10, null))));
        assertEquals(3, service.list(owner,
            new ListQuery(null, null, "   ", null, null, null, null, 1, 10, null)).total());
        assertHidden(service.list(owner,
            new ListQuery(null, null, "ALPHA-HOST.EXAMPLE", null, null, null, null, 1, 100, null)), hidden);
        assertHidden(service.list(owner,
            new ListQuery(null, null, "BETA-HOST.EXAMPLE", null, null, null, null, 1, 100, null)), hidden);

        // port: exact match for PG & Doris, blank ignored, isolated
        assertEquals(List.of(pgTwo, pgOne), ids(service.list(owner,
            new ListQuery(null, null, null, "5432", null, null, null, 1, 10, null))));
        assertEquals(List.of(dorisOne), ids(service.list(owner,
            new ListQuery(null, null, null, "9030", null, null, null, 1, 10, null))));
        assertEquals(3, service.list(owner,
            new ListQuery(null, null, null, "   ", null, null, null, 1, 10, null)).total());
        assertHidden(service.list(owner,
            new ListQuery(null, null, null, "5432", null, null, null, 1, 100, null)), hidden);
        assertHidden(service.list(owner,
            new ListQuery(null, null, null, "9030", null, null, null, 1, 100, null)), hidden);

        // description: exact match without trimming, blank ignored, isolated
        assertEquals(List.of(pgOne), ids(service.list(owner,
            new ListQuery(null, null, null, null, "  padded pg desc  ", null, null, 1, 10, null))));
        assertEquals(List.of(), ids(service.list(owner,
            new ListQuery(null, null, null, null, "padded pg desc", null, null, 1, 10, null))));
        assertEquals(List.of(dorisOne), ids(service.list(owner,
            new ListQuery(null, null, null, null, "doris exact desc", null, null, 1, 10, null))));
        assertEquals(3, service.list(owner,
            new ListQuery(null, null, null, null, "   ", null, null, 1, 10, null)).total());
        assertHidden(service.list(owner,
            new ListQuery(null, null, null, null, "  padded pg desc  ", null, null, 1, 100, null)), hidden);
        assertHidden(service.list(owner,
            new ListQuery(null, null, null, null, "doris exact desc", null, null, 1, 100, null)), hidden);

        // createTime: exact UTC point, non-zero offset equivalence, closed range, equal bounds, year bounds, isolated
        assertEquals(List.of(pgOne), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, "2026-02-01T10:00:00.123456Z", null, 1, 10, null))));
        assertEquals(List.of(dorisOne), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, "2026-02-02T20:30:00+08:00", null, 1, 10, null))));
        assertEquals(List.of(dorisOne), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, "2026-02-02T07:30:00-05:00", null, 1, 10, null))));
        assertEquals(List.of(dorisOne, pgOne), ids(service.list(owner,
            new ListQuery(null, null, null, null, null,
                "2026-02-01T10:00:00.123456Z,2026-02-02T20:30:00+08:00", null, 1, 10, null))));
        assertEquals(List.of(dorisOne), ids(service.list(owner,
            new ListQuery(null, null, null, null, null,
                "2026-02-02T12:30:00Z,2026-02-02T20:30:00+08:00", null, 1, 10, null))));
        assertEquals(3, service.list(owner,
            new ListQuery(null, null, null, null, null,
                "0001-01-01T00:00:00Z,9999-12-31T23:59:59Z", null, 1, 10, null)).total());
        assertEquals(3, service.list(owner,
            new ListQuery(null, null, null, null, null, "   ", null, 1, 10, null)).total());
        assertHidden(service.list(owner, new ListQuery(null, null, null, null, null,
            "2026-02-01T10:00:00.123456Z", null, 1, 100, null)), hidden);
        assertHidden(service.list(owner, new ListQuery(null, null, null, null, null,
            "2026-02-02T12:30:00Z", null, 1, 100, null)), hidden);
        assertHidden(service.list(owner, new ListQuery(null, null, null, null, null,
            "2026-02-01T00:00:00Z,2026-02-03T23:59:59Z", null, 1, 100, null)), hidden);

        // ids: single, multi, deduplicated, 100-part limit accepted, cross-tenant and soft-deleted isolated
        assertEquals(List.of(pgOne), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, null, pgOne, 1, 10, null))));
        assertEquals(List.of(dorisOne, pgOne), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, null, dorisOne + "," + pgOne + "," + dorisOne, 1, 10, null))));
        String hundredParts = String.join(",", Collections.nCopies(100, pgOne));
        assertEquals(List.of(pgOne), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, null, hundredParts, 1, 10, null))));
        var isolatedOnly = service.list(owner, new ListQuery(null, null, null, null, null, null,
            String.join(",", hidden), 1, 10, null));
        assertEquals(0, isolatedOnly.total());
        assertTrue(isolatedOnly.list().isEmpty());
        assertEquals(List.of(pgOne), ids(service.list(owner, new ListQuery(null, null, null, null, null, null,
            pgOne + "," + String.join(",", hidden), 1, 10, null))));
        assertHidden(service.list(owner, new ListQuery(null, null, null, null, null, null,
            pgOne + "," + String.join(",", hidden), 1, 100, null)), hidden);
        assertEquals(3, service.list(owner,
            new ListQuery(null, null, null, null, null, null, "   ", 1, 10, null)).total());
    }

    @Test
    void listRejectsInvalidFilterAndPaginationValuesViaServiceAndController() throws Exception {
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new DatasourceController(service))
            .setControllerAdvice(new ApiExceptionHandler()).build();

        List<String> invalidTypes = List.of(
            " ",
            "   ",
            "MySQL",
            "PostgreSQL,MySQL",
            "PostgreSQL,",
            ",Doris",
            "PostgreSQL,,Doris",
            " PostgreSQL ",
            "PostgreSQL, Doris",
            String.join(",", Collections.nCopies(11, "PostgreSQL")),
            String.join(",", Collections.nCopies(12, "PostgreSQL")),
            " ".repeat(129));
        for (String value : invalidTypes) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.list(owner, new ListQuery(null, value, null, null, null, null, null, 1, 10, null)));
            assertEquals(400, ex.getStatusCode().value(), "expected 400 for type=" + value);
            assertEquals("数据源类型无效", ex.getReason());
        }
        mvc.perform(get("/wdata/datasources").param("datasourceType", " ")
                .requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isBadRequest())
            .andExpect(jsonPath("$.success").value(false))
            .andExpect(jsonPath("$.code").value("400"))
            .andExpect(jsonPath("$.msg").value("数据源类型无效"));
        mvc.perform(get("/wdata/datasources").param("datasourceType", "PostgreSQL,MySQL")
                .requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isBadRequest())
            .andExpect(jsonPath("$.success").value(false))
            .andExpect(jsonPath("$.code").value("400"))
            .andExpect(jsonPath("$.msg").value("数据源类型无效"));

        for (String value : List.of("a".repeat(254), " ".repeat(254))) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.list(owner, new ListQuery(null, null, value, null, null, null, null, 1, 10, null)));
            assertEquals(400, ex.getStatusCode().value());
            assertEquals("分页或筛选条件无效", ex.getReason());
        }

        List<String> invalidPorts = List.of("abc", "+5432", "-5432", "0", "05432", "65536",
            " 5432 ", "99999999999999999999", "5432,9030");
        for (String value : invalidPorts) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.list(owner, new ListQuery(null, null, null, value, null, null, null, 1, 10, null)));
            assertEquals(400, ex.getStatusCode().value(), "expected 400 for port=" + value);
            assertEquals("分页或筛选条件无效", ex.getReason());
        }
        mvc.perform(get("/wdata/datasources").param("port", "abc")
                .requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isBadRequest())
            .andExpect(jsonPath("$.success").value(false))
            .andExpect(jsonPath("$.code").value("400"))
            .andExpect(jsonPath("$.msg").value("分页或筛选条件无效"));
        mvc.perform(get("/wdata/datasources").param("port", "5432").param("port", "9030")
                .requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isBadRequest())
            .andExpect(jsonPath("$.success").value(false))
            .andExpect(jsonPath("$.code").value("400"))
            .andExpect(jsonPath("$.msg").value("分页或筛选条件无效"));

        for (String value : List.of("d".repeat(513), " ".repeat(513))) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.list(owner, new ListQuery(null, null, null, null, value, null, null, 1, 10, null)));
            assertEquals(400, ex.getStatusCode().value());
            assertEquals("分页或筛选条件无效", ex.getReason());
        }

        List<String> invalidTimes = List.of(
            "bad",
            "2026-01-01",
            "2026-01-01T00:00:00",
            "2026-01-01T00:00:00Z,",
            ",2026-01-01T00:00:00Z",
            "2026-01-01T00:00:00Z, 2026-01-02T00:00:00Z",
            " 2026-01-01T00:00:00Z",
            "2026-01-01T00:00:00Z,2026-01-02T00:00:00Z,2026-01-03T00:00:00Z",
            "2026-01-02T00:00:00Z,2026-01-01T00:00:00Z",
            "0000-12-31T23:59:59Z",
            "+10000-01-01T00:00:00Z",
            "0001-01-01T00:00:00+08:00",
            "9999-12-31T23:00:00-08:00",
            "+999999999-12-31T23:59:59-18:00",
            "-999999999-01-01T00:00:00+18:00");
        for (String value : invalidTimes) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.list(owner, new ListQuery(null, null, null, null, null, value, null, 1, 10, null)));
            assertEquals(400, ex.getStatusCode().value(), "expected 400 for createTime=" + value);
            assertEquals("分页或筛选条件无效", ex.getReason());
        }

        List<String> invalidIds = List.of(
            "0",
            "-1",
            "+1",
            "01",
            "abc",
            "1,",
            ",1",
            "1,,2",
            " 1",
            "1, 2",
            "9999999999999999999",
            String.join(",", Collections.nCopies(101, "1")));
        for (String value : invalidIds) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.list(owner, new ListQuery(null, null, null, null, null, null, value, 1, 10, null)));
            assertEquals(400, ex.getStatusCode().value(), "expected 400 for ids=" + value);
            assertEquals("分页或筛选条件无效", ex.getReason());
        }

        List<int[]> invalidPages = List.of(
            new int[] { 0, 10 },
            new int[] { -1, 10 },
            new int[] { 1, 0 },
            new int[] { 1, -1 },
            new int[] { 1, 101 },
            new int[] { 1, 9999 },
            new int[] { 10001, 100 });
        for (int[] pair : invalidPages) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.list(owner, new ListQuery(null, null, null, null, null, null, null,
                    pair[0], pair[1], null)));
            assertEquals(400, ex.getStatusCode().value(),
                "expected 400 for page=" + pair[0] + ", size=" + pair[1]);
            assertEquals("分页或筛选条件无效", ex.getReason());
        }
        for (String badSize : List.of("-1", "9999", "0", "101")) {
            mvc.perform(get("/wdata/datasources").param("size", badSize)
                    .requestAttr(IdentityFilter.PRINCIPAL, owner))
                .andExpect(MockMvcResultMatchers.status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.code").value("400"))
                .andExpect(jsonPath("$.msg").value("分页或筛选条件无效"));
        }
    }

    @Test
    void listSupportsSixSortsCombinedFiltersOverflowPageAndControllerPassthrough() throws Exception {
        String secret = REPLACEMENT;
        String s1 = service.create(owner, new Input(null, "combo-pg-a", "PostgreSQL", "combo-a.example", 5432,
            "db_a", "public", "reader", secret, "require", "combo shared desc", null, "0", List.of()));
        String s2 = service.create(owner, new Input(null, "combo-doris-b", "Doris", "combo-b.example", 9030,
            "db_b", "db_b", "doris_reader", secret, "disable", "combo doris desc", null, "0", List.of()));
        String s3 = service.create(owner, new Input(null, "combo-pg-c", "PostgreSQL", "combo-a.example", 5432,
            "db_c", "public", "reader", secret, "require", "combo shared desc", null, "0", List.of()));
        String s4 = service.create(owner, new Input(null, "combo-doris-d", "Doris", "combo-d.example", 9030,
            "db_d", "db_d", "doris_reader", secret, "disable", "combo doris desc", null, "0", List.of()));
        assertTrue(Long.parseLong(s1) < Long.parseLong(s2));
        assertTrue(Long.parseLong(s2) < Long.parseLong(s3));
        assertTrue(Long.parseLong(s3) < Long.parseLong(s4));

        // Distinct create_time order with tie on (s1, s4)
        setCreateTime(tenant, s3, Instant.parse("2026-03-01T00:00:00Z"));
        setCreateTime(tenant, s1, Instant.parse("2026-03-02T00:00:00Z"));
        setCreateTime(tenant, s4, Instant.parse("2026-03-02T00:00:00Z"));
        setCreateTime(tenant, s2, Instant.parse("2026-03-03T00:00:00Z"));

        // Distinct update_time order with tie on (s1, s3)
        setUpdateTime(tenant, s2, Instant.parse("2026-04-01T00:00:00Z"));
        setUpdateTime(tenant, s1, Instant.parse("2026-04-02T00:00:00Z"));
        setUpdateTime(tenant, s3, Instant.parse("2026-04-02T00:00:00Z"));
        setUpdateTime(tenant, s4, Instant.parse("2026-04-03T00:00:00Z"));

        assertEquals(List.of(s1, s2, s3, s4), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, null, null, 1, 10, "id,asc"))));
        assertEquals(List.of(s4, s3, s2, s1), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, null, null, 1, 10, "id,desc"))));
        assertEquals(List.of(s3, s1, s4, s2), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, null, null, 1, 10, "createTime,asc"))));
        assertEquals(List.of(s2, s4, s1, s3), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, null, null, 1, 10, "createTime,desc"))));
        assertEquals(List.of(s2, s1, s3, s4), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, null, null, 1, 10, "updateTime,asc"))));
        assertEquals(List.of(s4, s3, s1, s2), ids(service.list(owner,
            new ListQuery(null, null, null, null, null, null, null, 1, 10, "updateTime,desc"))));

        // Overflow page returns empty list with real total
        var overflow = service.list(owner,
            new ListQuery(null, null, null, null, null, null, null, 3, 2, "id,asc"));
        assertEquals(4, overflow.total());
        assertTrue(overflow.list().isEmpty());

        // Multi-condition combination via Service & standalone MockMvc passthrough
        var combined = service.list(owner, new ListQuery(
            "combo-pg",
            "PostgreSQL,Doris",
            "COMBO-A.EXAMPLE",
            "5432",
            "combo shared desc",
            "2026-03-01T00:00:00Z,2026-03-02T08:00:00+08:00",
            s1 + "," + s2 + "," + s3,
            1,
            1,
            "updateTime,desc"));
        assertEquals(2, combined.total());
        assertEquals(List.of(s3), ids(combined));

        MockMvc mvc = MockMvcBuilders.standaloneSetup(new DatasourceController(service))
            .setControllerAdvice(new ApiExceptionHandler()).build();
        mvc.perform(get("/wdata/datasources")
                .param("name", "combo-pg")
                .param("datasourceType", "PostgreSQL,Doris")
                .param("ip", "COMBO-A.EXAMPLE")
                .param("port", "5432")
                .param("description", "combo shared desc")
                .param("createTime", "2026-03-01T00:00:00Z,2026-03-02T08:00:00+08:00")
                .param("ids", s1 + "," + s2 + "," + s3)
                .param("sort", "updateTime,desc")
                .param("page", "1")
                .param("size", "1")
                .requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.data.total").value(2))
            .andExpect(jsonPath("$.data.list.length()").value(1))
            .andExpect(jsonPath("$.data.list[0].id").value(s3));

        mvc.perform(get("/wdata/datasources")
                .param("sort", "id,asc")
                .param("page", "2")
                .param("size", "2")
                .requestAttr(IdentityFilter.PRINCIPAL, owner))
            .andExpect(MockMvcResultMatchers.status().isOk())
            .andExpect(jsonPath("$.data.total").value(4))
            .andExpect(jsonPath("$.data.list[0].id").value(s3))
            .andExpect(jsonPath("$.data.list[1].id").value(s4));
    }

    private long createProject(Principal principal) {
        return Long.parseLong(inTxResult(() -> projects.create(principal,
            new ProjectInput("数据源测试", Long.toString(principal.userId()), null, "1", null))));
    }

    private void addMember(long project) {
        inTx(() -> projects.addMember(owner, project, 22));
    }

    private void addReader(long project) {
        addMember(project);
        grantReader(project);
    }

    private long grantReader(long project) {
        long role = Long.parseLong(inTxResult(() -> roles.create(owner, project,
            new RoleInput("数据源查看", "source_reader", 2, "0", null, List.of("da:dataSource:query")))));
        inTx(() -> roles.assign(owner, project, 22, List.of(Long.toString(role))));
        return role;
    }

    private void revokeProjectAssignmentPermission(long project) {
        jdbc.update("DELETE FROM wdata_project_role_permission WHERE tenant_id=:tenant AND project_id=:project "
            + "AND permission='da:dataSource:assign' AND role_id IN "
            + "(SELECT id FROM wdata_project_role WHERE tenant_id=:tenant AND project_id=:project "
            + "AND is_system AND code='gly')",
            new MapSqlParameterSource("tenant", tenant).addValue("project", project));
    }

    private byte[] ciphertext(long ownerTenant, String id) {
        return jdbc.queryForObject("SELECT secret_bytes FROM wdata_datasource_secret "
            + "WHERE tenant_id=:tenant AND datasource_id=:id",
            new MapSqlParameterSource("tenant", ownerTenant).addValue("id", Long.parseLong(id)), byte[].class);
    }

    private String config(long ownerTenant, String id) {
        return jdbc.queryForObject("SELECT datasource_config::text FROM da_datasource WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", ownerTenant).addValue("id", Long.parseLong(id)), String.class);
    }

    private long version(long ownerTenant, String id) {
        Long value = jdbc.queryForObject("SELECT version FROM da_datasource WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", ownerTenant).addValue("id", Long.parseLong(id)), Long.class);
        return value == null ? -1L : value;
    }

    private void setCreateTime(String id, Instant instant) {
        setCreateTime(tenant, id, instant);
    }

    private void setCreateTime(long ownerTenant, String id, Instant instant) {
        jdbc.update("UPDATE da_datasource SET create_time=:ts WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", ownerTenant).addValue("id", Long.parseLong(id))
                .addValue("ts", Timestamp.from(instant)));
    }

    private void setUpdateTime(long ownerTenant, String id, Instant instant) {
        jdbc.update("UPDATE da_datasource SET update_time=:ts WHERE tenant_id=:tenant AND id=:id",
            new MapSqlParameterSource("tenant", ownerTenant).addValue("id", Long.parseLong(id))
                .addValue("ts", Timestamp.from(instant)));
    }

    private static List<String> ids(DatasourceModels.Page<Datasource> page) {
        return page.list().stream().map(Datasource::id).toList();
    }

    private static void assertHidden(DatasourceModels.Page<Datasource> page, List<String> hidden) {
        for (String id : hidden) {
            assertFalse(ids(page).contains(id), "cross-tenant or soft-deleted record leaked: " + id);
        }
    }

    private long count(String query) {
        Long count = jdbc.queryForObject(query, new MapSqlParameterSource("tenant", tenant), Long.class);
        return count == null ? 0L : count;
    }

    private static Input sample(String id, String name, String password, String validFlag, long... projectIds) {
        List<String> ids = Arrays.stream(projectIds).mapToObj(Long::toString).toList();
        return new Input(id, name, "PostgreSQL", "db.example", 5432, "test_db", "public", "reader",
            password, "require", "隔离数据源", null, validFlag, ids);
    }

    private static Input dorisSample(String name, String password, String validFlag, long... projectIds) {
        List<String> ids = Arrays.stream(projectIds).mapToObj(Long::toString).toList();
        return new Input(null, name, "Doris", "doris.example", 9030, "demo_db", "demo_db", "doris_reader",
            password, "disable", "隔离Doris数据源", null, validFlag, ids);
    }

    private static Input target(Input original, String host, int port, String username, String password,
        String sslMode) {
        return new Input(original.id(), original.datasourceName(), original.datasourceType(), host, port,
            original.database(), original.schema(), username, password, sslMode, original.description(),
            original.remark(), original.validFlag(), original.projectIds());
    }

    private static Principal principal(long user, long tenant, Set<String> permissions) {
        return new Principal(user, tenant, "test-user", false, permissions, "Bearer test", Long.toString(tenant));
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
}
