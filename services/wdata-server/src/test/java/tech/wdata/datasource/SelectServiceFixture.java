package tech.wdata.datasource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Base64;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.datasource.DatasourceModels.Input;
import tech.wdata.project.ProjectAccess;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Person;
import tech.wdata.security.IdentityClient.Principal;

/**
 * {@link DatasourceService} wired to the isolated stack's business database, with one project whose
 * owner is its only member and the datasources an entry test registers: the base of the read-only
 * query entry tests against real PostgreSQL and real Doris. Every account comes from the runner
 * through the environment; the rows are removed when the fixture closes.
 */
final class SelectServiceFixture implements AutoCloseable {
    /** The platform permissions discovery and the entry need. */
    static final Set<String> PLATFORM = Set.of("att:project:add", "att:project:query",
        "att:projectUserRel:edit", "att:project:role:list", "att:project:role:add",
        "da:dataSource:list", "da:dataSource:query", "da:dataSource:add", "da:dataSource:edit", "da:dataSource:test",
        "da:dataSource:assign");
    /**
     * A port of the target hosts nothing listens on. It is on the connector's allow-list, so a
     * statement that gets past the rules ends as the connector's own connection refusal, never as a
     * 400: a 400 against it can only come from the rules.
     */
    static final int CLOSED_PORT = 1;
    final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    final NamedParameterJdbcTemplate jdbc;
    final DatasourceService datasources;
    long project;
    long pgDatasource;

    private SelectServiceFixture(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions,
        ProjectAccess access, PgDatasourceConnector connector) {
        this.jdbc = jdbc;
        this.datasources = new DatasourceService(jdbc, transactions, access,
            new DatasourceSecrets(Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(java.nio.charset.StandardCharsets.UTF_8))),
            connector, new DorisDatasourceConnector(connector));
    }

    static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing isolated environment: " + name);
        return value;
    }

    /** Opens the fixture with a project and its PostgreSQL source; a Doris endpoint is allowed when the runner passed one. */
    static SelectServiceFixture open() {
        String url = required("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-select-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, required("WDATA_TEST_DB_USER"),
            required("WDATA_TEST_DB_PASSWORD"));
        NamedParameterJdbcTemplate jdbc = new NamedParameterJdbcTemplate(ds);
        TransactionTemplate transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        ProjectAccess access = new ProjectAccess(jdbc, new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        String pgHost = required("WDATA_TEST_SOURCE_HOST");
        String allowed = pgHost + ":" + required("WDATA_TEST_SOURCE_PORT") + "," + pgHost + ":" + CLOSED_PORT;
        if (System.getenv("WDATA_E2E_DORIS_HOST") != null) {
            String dorisHost = required("WDATA_E2E_DORIS_HOST");
            allowed += "," + dorisHost + ":" + required("WDATA_E2E_DORIS_PORT") + "," + dorisHost + ":" + CLOSED_PORT;
        }
        IdentityClient identity = mock(IdentityClient.class);
        when(identity.getUser(any(), anyLong())).thenAnswer(call -> new Person(
            Long.toString(call.getArgument(1)), "test-user", "测试用户", null));
        tech.wdata.project.ProjectService projects = new tech.wdata.project.ProjectService(jdbc, identity, access,
            new tech.wdata.project.ProjectRoleService(jdbc, access, identity),
            new tech.wdata.scheduler.JdbcSchedulerProjectLinks(jdbc));
        SelectServiceFixture fixture = new SelectServiceFixture(jdbc, transactions, access,
            new PgDatasourceConnector(allowed));
        fixture.project = Long.parseLong(transactions.execute(status -> projects.create(fixture.principal(11),
            new tech.wdata.project.ProjectModels.ProjectInput("查询测试", "11", null, "1", null))));
        fixture.pgDatasource = fixture.postgresql("查询源-11", Integer.parseInt(required("WDATA_TEST_SOURCE_PORT")));
        return fixture;
    }

    /** A PostgreSQL source of the runner's target database on the registered schema, on the given port. */
    long postgresql(String name, int port) {
        return register("PostgreSQL", name, required("WDATA_TEST_SOURCE_HOST"), port,
            required("WDATA_TEST_SOURCE_DATABASE"), "fixture", required("WDATA_TEST_SOURCE_USER"),
            required("WDATA_TEST_SOURCE_PASSWORD"));
    }

    /** A Doris source of the runner's read-only database on the given port. */
    long doris(String name, int port) {
        String database = required("WDATA_E2E_DORIS_DATABASE");
        return register("Doris", name, required("WDATA_E2E_DORIS_HOST"), port, database, database,
            required("WDATA_E2E_DORIS_USERNAME"), required("WDATA_E2E_DORIS_PASSWORD"));
    }

    /**
     * Points a registered, enabled datasource at {@link #CLOSED_PORT}: creating an enabled datasource
     * tests its connection, so the row is turned afterwards. The datasource is still enabled and
     * assigned, but nothing can connect to it.
     */
    void cutOff(long datasourceId) {
        port(datasourceId, CLOSED_PORT);
    }

    /** Points the datasource back at its real port. */
    void reconnect(long datasourceId, int port) {
        port(datasourceId, port);
    }

    private void port(long datasourceId, int port) {
        assertEquals(1, jdbc.update("UPDATE da_datasource SET port = :port WHERE tenant_id = :tenant AND id = :id",
            new MapSqlParameterSource("port", port).addValue("tenant", tenant).addValue("id", datasourceId)));
    }

    private long register(String type, String name, String host, int port, String database, String schema,
        String username, String password) {
        return Long.parseLong(datasources.create(principal(11), new Input(null, name, type, host, port, database,
            schema, username, password, "disable", "synthetic", null, "1", List.of(Long.toString(project)))));
    }

    /** A user of the tenant who is a member of the project unless told otherwise. */
    Principal principal(long user) {
        return principal(user, true);
    }

    Principal principal(long user, boolean member) {
        Principal principal = new Principal(user, tenant, "test-user", false, PLATFORM, "Bearer test",
            Long.toString(tenant));
        if (member && user != 11) {
            jdbc.update("INSERT INTO att_project_user_rel (tenant_id,project_id,user_id,valid_flag,del_flag) "
                + "VALUES (:tenant,:project,:user,'1','0') ON CONFLICT DO NOTHING",
                new MapSqlParameterSource("tenant", tenant).addValue("project", project).addValue("user", user));
        }
        return principal;
    }

    @Override
    public void close() {
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (String table : List.of("wdata_datasource_secret", "da_datasource_project_rel", "da_datasource",
            "att_project_user_rel", "att_project", "wdata_project_member_role", "wdata_project_role_permission",
            "wdata_project_role")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }
}
