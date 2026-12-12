package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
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
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.datasource.DatasourceModels.Datasource;
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.datasource.PgDatasourceConnector.TableInfo;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectModels.RoleInput;
import tech.wdata.project.ProjectRoleService;
import tech.wdata.project.ProjectService;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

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
        ProjectAccess access = new ProjectAccess(jdbc);
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        roles = new ProjectRoleService(jdbc, access);
        projects = new ProjectService(jdbc, identity, access, roles);
        secrets = new DatasourceSecrets(Base64.getEncoder().encodeToString(
            "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8)));
        connector = mock(PgDatasourceConnector.class);
        service = new DatasourceService(jdbc, transactions, access, secrets, connector);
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
        DatasourceService tested = new DatasourceService(jdbc, transactions, new ProjectAccess(jdbc), secrets,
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
        DatasourceService noKey = new DatasourceService(jdbc, transactions, new ProjectAccess(jdbc),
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

    private long count(String query) {
        Long count = jdbc.queryForObject(query, new MapSqlParameterSource("tenant", tenant), Long.class);
        return count == null ? 0L : count;
    }

    private static Input sample(String id, String name, String password, String validFlag, long... projectIds) {
        List<String> ids = Arrays.stream(projectIds).mapToObj(Long::toString).toList();
        return new Input(id, name, "PostgreSQL", "db.example", 5432, "test_db", "public", "reader",
            password, "require", "隔离数据源", null, validFlag, ids);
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
