package tech.wdata.metadata;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tech.wdata.metadata.MetadataModels.Id;
import tech.wdata.metadata.MetadataModels.Page;
import tech.wdata.metadata.MetadataModels.TableInfo;
import tech.wdata.metadata.MetadataModels.TableInput;
import tech.wdata.metadata.MetadataModels.TableQuery;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The latest-metadata page against the isolated PostgreSQL with the migrations: manual
 * registration, filtering, publish and unpublish, and the edit guard on published rows. The
 * collection runs of other test classes may leave mc_db rows; each class owns its tenant only.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class MetadataStructuredPostgresTest {
    private static final Set<String> METADATA = Set.of("mc:metadata:table:list", "mc:metadata:table:query",
        "mc:metadata:table:add", "mc:metadata:table:edit", "mc:metadata:table:detail",
        "md:released:structured:table:list", "md:released:structured:table:detail");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private StructuredMetadataService service;
    private Principal owner;
    private long dbId;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-metadata-structured-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        TransactionTemplate transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        service = new StructuredMetadataService(jdbc, transactions);
        owner = new Principal(11, tenant, "test-user", false, METADATA, "Bearer test", Long.toString(tenant));
        jdbc.update("INSERT INTO mc_db (tenant_id,datasource_id,db_type,db_name,schema_name) "
            + "VALUES (:tenant,77,'PostgreSQL','wi18_biz','wdata')", new MapSqlParameterSource("tenant", tenant));
        dbId = jdbc.queryForObject("SELECT id FROM mc_db WHERE tenant_id=:tenant AND db_name='wi18_biz'",
            new MapSqlParameterSource("tenant", tenant), Long.class);
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (String table : List.of("mc_table_log", "mc_table", "mc_db")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    private TableInput input(String name) {
        return new TableInput(Long.toString(dbId), name, "手工登记的表", "说明", null);
    }

    @Test
    void registerListFilterAndEditUnpublishedOnly() {
        Id created = service.register(owner, input("dwd_manual_order"));
        Page<TableInfo> page = service.tables(owner, new TableQuery(null, null, null, 1, 10, null), false);
        assertEquals(1, page.total());
        TableInfo row = page.list().get(0);
        assertEquals("dwd_manual_order", row.tableName());
        assertEquals("0", row.status());
        assertEquals("wi18_biz", row.dbName());
        assertEquals("wdata", row.schemaName());
        assertEquals(1, row.version());
        assertEquals(1, service.tables(owner, new TableQuery(Long.toString(dbId), null, null, 1, 10, null), false).total());
        assertEquals(0, service.tables(owner, new TableQuery(null, "no_such", null, 1, 10, null), false).total());
        assertEquals(1, service.tables(owner, new TableQuery(null, "dwd_manual", null, 1, 10, null), false).total());
        // A duplicate name in the same database is refused.
        assertEquals(409, status(() -> service.register(owner, input("dwd_manual_order"))));
        // Editing bumps the version and writes a 变更 log; the log names manual work, not an instance.
        service.update(owner, Long.parseLong(created.id()), input("dwd_manual_order_renamed"));
        TableInfo updated = service.tables(owner, new TableQuery(null, "renamed", null, 1, 10, null), false).list().get(0);
        assertEquals(2, updated.version());
        assertEquals(1, count("SELECT count(*) FROM mc_table_log WHERE tenant_id=:tenant AND update_type='变更' "
            + "AND update_msg='手工修改'", new MapSqlParameterSource("tenant", tenant)));
        // 定版 flips the status and locks editing; 取消定版 unlocks it.
        service.changeStatus(owner, Long.parseLong(created.id()), "1");
        assertEquals("1", service.tables(owner, new TableQuery(null, null, "1", 1, 10, null), false).list().get(0).status());
        assertEquals(409, status(() -> service.update(owner, Long.parseLong(created.id()), input("dwd_manual_order_renamed"))));
        service.changeStatus(owner, Long.parseLong(created.id()), "0");
        assertEquals("0", service.tables(owner, new TableQuery(null, "renamed", "0", 1, 10, null), false).list().get(0).status());
        // 发布与取消都是写操作：改状态要 edit 权限。
        assertEquals(403, status(() -> service.changeStatus(
            new Principal(11, tenant, "test-user", false, Set.of("mc:metadata:table:list"), "Bearer test",
                Long.toString(tenant)),
            Long.parseLong(created.id()), "1")));
    }

    @Test
    void validationAndCrossTenantGuards() {
        assertEquals(400, status(() -> service.register(owner, new TableInput(null, "", null, null, null))));
        assertEquals(400, status(() -> service.register(owner, input("  "))));
        assertEquals(404, status(() -> service.register(owner,
            new TableInput("999999", "dwd_x", null, null, null))));
        // Another tenant's table and db are invisible.
        Principal other = new Principal(11, tenant + 1, "test-user", false, METADATA, "Bearer test",
            Long.toString(tenant + 1));
        Id created = service.register(owner, input("dwd_guard"));
        assertEquals(404, status(() -> service.update(other, Long.parseLong(created.id()), input("dwd_guard"))));
        assertEquals(404, status(() -> service.changeStatus(other, Long.parseLong(created.id()), "1")));
        assertEquals(403, status(() -> service.tables(
            new Principal(11, tenant, "test-user", false, Set.of("da:dataSource:query"), "Bearer test",
                Long.toString(tenant)),
            new TableQuery(null, null, null, 1, 10, null), false)));
    }

    private int count(String sql, MapSqlParameterSource args) {
        Long value = jdbc.queryForObject(sql, args, Long.class);
        return value == null ? 0 : value.intValue();
    }

    private static int status(Action action) {
        try {
            action.run();
            return 200;
        } catch (ResponseStatusException ex) {
            return ex.getStatusCode().value();
        }
    }

    private interface Action {
        void run();
    }
}
