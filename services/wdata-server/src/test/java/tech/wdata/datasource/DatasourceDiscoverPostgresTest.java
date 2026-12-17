package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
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
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.datasource.DatasourceService.DiscoveredColumn;
import tech.wdata.datasource.DatasourceService.Discoverable;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.linkage.SchedulerProjectLinks;
import tech.wdata.project.ProjectAccess;
import tech.wdata.project.ProjectModels.ProjectInput;
import tech.wdata.project.ProjectRoleService;
import tech.wdata.project.ProjectService;
import tech.wdata.scheduler.JdbcSchedulerProjectLinks;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The two methods the modeling domain uses to pick a column for an asset relation: which datasources may be
 * discovered in a project, and whether one column may be discovered. Both must answer exactly as the
 * datasource page's discovery endpoints would.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class DatasourceDiscoverPostgresTest {
    private static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query", "att:project:remove",
        "att:project:project:add", "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit",
        "da:dataSource:remove", "da:dataSource:test", "da:dataSource:assign");
    /** A synthetic password for the synthetic datasources of this test; it never leaves the test database. */
    private static final String SYNTHETIC_PASSWORD = "synthetic-only-password";

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate transactions;
    private ProjectService projects;
    private DatasourceService service;
    private Principal owner;
    private Principal member;
    private long project;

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
        ProjectRoleService roles = new ProjectRoleService(jdbc, access, identity);
        projects = new ProjectService(jdbc, identity, access, roles, links);
        DatasourceSecrets secrets = new DatasourceSecrets(Base64.getEncoder().encodeToString(
            "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8)));
        PgDatasourceConnector connector = mock(PgDatasourceConnector.class);
        service = new DatasourceService(jdbc, transactions, access, secrets, connector, mock(DorisDatasourceConnector.class));
        owner = principal(11, tenant, PLATFORM);
        member = principal(22, tenant, PLATFORM);
        project = Long.parseLong(transactions.execute(status -> projects.create(owner,
            new ProjectInput("发现测试", Long.toString(owner.userId()), null, "1", null))));
        transactions.executeWithoutResult(status -> projects.addMember(owner, project, member.userId()));
        when(connector.columns(any(), anyString(), anyString(), eq("orders"))).thenReturn(List.of(
            new ColumnInfo("id", "bigint", 19, 0, false, "主键", true, 1, null),
            new ColumnInfo("amount", "numeric(10,2)", 10, 2, true, "金额", false, 2, null)));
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
    void discoverableListsOnlyEnabledDatasourcesAssignedToTheProject() {
        long assigned = datasource("pg-assigned", "1", true);
        datasource("pg-unassigned", "1", false);
        long disabled = datasource("pg-disabled", "0", true);

        List<Discoverable> found = service.discoverable(owner, project);
        assertEquals(1, found.size());
        assertEquals(assigned, found.get(0).id());
        assertEquals("pg-assigned", found.get(0).name());
        assertEquals("PostgreSQL", found.get(0).type());

        // The same project checks as the discovery endpoints: platform permission, membership and role grants.
        assertEquals(403, status(() -> service.discoverable(
            principal(22, tenant, Set.of("att:project:query")), project)));
        assertEquals(403, status(() -> service.discoverable(member, project)));
        assertEquals(404, status(() -> service.discoverable(owner, project + 1000)));
        Principal stranger = principal(11, tenant + 1, PLATFORM);
        assertEquals(404, status(() -> service.discoverable(stranger, project)));

        jdbc.update("UPDATE da_datasource SET valid_flag='1' WHERE id=:id", new MapSqlParameterSource("id", disabled));
        jdbc.update("UPDATE da_datasource SET valid_flag='0' WHERE id=:id", new MapSqlParameterSource("id", assigned));
        List<Discoverable> after = service.discoverable(owner, project);
        assertEquals(1, after.size());
        assertEquals(disabled, after.get(0).id());

        jdbc.update("UPDATE da_datasource_project_rel SET valid_flag='0' WHERE tenant_id=:tenant AND datasource_id=:id",
            new MapSqlParameterSource("tenant", tenant).addValue("id", disabled));
        assertEquals(0, service.discoverable(owner, project).size());
    }

    @Test
    void discoverColumnAnswersOnlyForColumnsTheCallerMayDiscover() {
        long assigned = datasource("pg-assigned", "1", true);
        long unassigned = datasource("pg-unassigned", "1", false);

        DiscoveredColumn found = service.discoverColumn(owner, project, assigned, "orders", "amount");
        assertEquals("pg-assigned", found.datasourceName());
        assertEquals("PostgreSQL", found.datasourceType());
        assertEquals("orders", found.tableName());
        assertEquals("amount", found.columnName());
        assertEquals("numeric(10,2)", found.columnType());

        // An unknown column and an unauthorized datasource are indistinguishable to the caller.
        assertEquals(404, status(() -> service.discoverColumn(owner, project, assigned, "orders", "secret")));
        assertEquals(404, status(() -> service.discoverColumn(owner, project, unassigned, "orders", "amount")));
        assertEquals(403, status(() -> service.discoverColumn(member, project, assigned, "orders", "amount")));
        assertEquals(404, status(() -> service.discoverColumn(owner, project + 1000, assigned, "orders", "amount")));
        assertEquals(400, status(() -> service.discoverColumn(owner, project, assigned, "or\nders", "amount")));
        assertEquals(404, status(() -> service.discoverColumn(owner, project, assigned, "orders", "amo\nunt")));

        jdbc.update("UPDATE da_datasource_project_rel SET valid_flag='0' WHERE tenant_id=:tenant AND datasource_id=:id",
            new MapSqlParameterSource("tenant", tenant).addValue("id", assigned));
        assertEquals(404, status(() -> service.discoverColumn(owner, project, assigned, "orders", "amount")));
    }

    private long datasource(String name, String validFlag, boolean assigned) {
        // The name doubles as the database name: two datasources of one tenant may not share a connection.
        String id = service.create(owner, new Input(null, name, "PostgreSQL", "db.example", 5432, name, name,
            "reader", SYNTHETIC_PASSWORD, "disable", "synthetic", null, validFlag,
            assigned ? List.of(Long.toString(project)) : List.of()));
        return Long.parseLong(id);
    }

    private static Principal principal(long user, long tenant, Set<String> permissions) {
        return new Principal(user, tenant, "test-user", false, permissions, "Bearer test", Long.toString(tenant));
    }

    private static int status(Runnable action) {
        return assertThrows(ResponseStatusException.class, action::run).getStatusCode().value();
    }
}
