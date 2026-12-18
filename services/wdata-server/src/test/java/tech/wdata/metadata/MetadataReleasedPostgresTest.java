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
import tech.wdata.metadata.MetadataModels.ColumnInfo;
import tech.wdata.metadata.MetadataModels.ColumnLinkInput;
import tech.wdata.metadata.MetadataModels.TableInfo;
import tech.wdata.metadata.MetadataModels.TableLog;
import tech.wdata.security.IdentityClient;
import tech.wdata.security.IdentityClient.Principal;

/**
 * The metadata detail and the released-metadata page against the isolated PostgreSQL: detail with
 * columns and version records, the per-column data-element association, and the released list's
 * read-only view behind its own permission strings.
 */
@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")
class MetadataReleasedPostgresTest {
    private static final Set<String> METADATA = Set.of("mc:metadata:table:list", "mc:metadata:table:query",
        "mc:metadata:table:add", "mc:metadata:table:edit", "mc:metadata:table:detail",
        "md:released:structured:table:list", "md:released:structured:table:detail");

    private final long tenant = ThreadLocalRandom.current().nextLong(1_000_000_000_000L, Long.MAX_VALUE - 1);
    private NamedParameterJdbcTemplate jdbc;
    private StructuredMetadataService service;
    private Principal owner;
    private Principal releasedReader;
    private long dbId;
    private long tableId;
    private long columnId;

    @BeforeEach
    void setup() {
        String url = System.getenv("WDATA_TEST_DB_URL");
        url += (url.contains("?") ? "&" : "?") + "ApplicationName=wdata-metadata-released-test";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, System.getenv("WDATA_TEST_DB_USER"),
            System.getenv("WDATA_TEST_DB_PASSWORD"));
        jdbc = new NamedParameterJdbcTemplate(ds);
        TransactionTemplate transactions = new TransactionTemplate(new DataSourceTransactionManager(ds));
        service = new StructuredMetadataService(jdbc, transactions);
        owner = new Principal(11, tenant, "test-user", false, METADATA, "Bearer test", Long.toString(tenant));
        releasedReader = new Principal(11, tenant, "test-user", false,
            Set.of("md:released:structured:table:list", "md:released:structured:table:detail"), "Bearer test",
            Long.toString(tenant));
        jdbc.update("INSERT INTO mc_db (tenant_id,datasource_id,db_type,db_name,schema_name) "
            + "VALUES (:tenant,77,'PostgreSQL','wi18_biz','wdata')", new MapSqlParameterSource("tenant", tenant));
        dbId = jdbc.queryForObject("SELECT id FROM mc_db WHERE tenant_id=:tenant AND db_name='wi18_biz'",
            new MapSqlParameterSource("tenant", tenant), Long.class);
        // Register one table with one column in the compare's shapes, then publish it.
        jdbc.update("INSERT INTO mc_table (tenant_id,db_id,datasource_id,table_name,table_comment,db_name,"
            + "schema_name,column_count) VALUES (:tenant,:db,77,'dwd_released','已定版的表','wi18_biz','wdata',1)",
            new MapSqlParameterSource("tenant", tenant).addValue("db", dbId));
        tableId = jdbc.queryForObject("SELECT id FROM mc_table WHERE tenant_id=:tenant AND table_name='dwd_released'",
            new MapSqlParameterSource("tenant", tenant), Long.class);
        jdbc.update("INSERT INTO mc_column (tenant_id,table_id,db_id,datasource_id,column_name,column_type) "
            + "VALUES (:tenant,:table,77,77,'id','bigint')",
            new MapSqlParameterSource("tenant", tenant).addValue("table", tableId));
        columnId = jdbc.queryForObject("SELECT id FROM mc_column WHERE tenant_id=:tenant AND table_id=:table",
            new MapSqlParameterSource("tenant", tenant).addValue("table", tableId), Long.class);
        jdbc.update("INSERT INTO mc_table_log (tenant_id,table_id,version,db_id,datasource_id,table_name,"
            + "update_type,update_msg) VALUES (:tenant,:table,1,77,77,'dwd_released','新增','采集登记')",
            new MapSqlParameterSource("tenant", tenant).addValue("table", tableId));
        service.changeStatus(owner, tableId, "1");
        assertEquals("1", scalar("SELECT status FROM mc_table WHERE id=:id", tableId));
    }

    @AfterEach
    void cleanup() {
        if (jdbc == null) return;
        MapSqlParameterSource tenants = new MapSqlParameterSource("tenants", List.of(tenant, tenant + 1));
        for (String table : List.of("mc_table_log", "mc_column", "mc_table", "mc_db")) {
            jdbc.update("DELETE FROM " + table + " WHERE tenant_id IN (:tenants)", tenants);
        }
    }

    @Test
    void detailColumnsVersionsAndAssociation() {
        TableInfo detail = service.table(owner, tableId, false);
        assertEquals("dwd_released", detail.tableName());
        assertEquals(1, detail.version());
        List<ColumnInfo> columns = service.columns(owner, tableId, false);
        assertEquals(1, columns.size());
        org.junit.jupiter.api.Assertions.assertNull(columns.get(0).dataElemId());
        // The 治理信息 association stores the data element id; editing is blocked once published.
        assertEquals(409, status(() -> service.linkColumn(owner, columnId, "42")));
        service.changeStatus(owner, tableId, "0");
        service.linkColumn(owner, columnId, "42");
        assertEquals("42", scalar("SELECT data_elem_id FROM mc_column WHERE id=:id", columnId));
        service.linkColumn(owner, columnId, "");
        org.junit.jupiter.api.Assertions.assertNull(jdbc.queryForObject(
            "SELECT data_elem_id FROM mc_column WHERE id=:id",
            new MapSqlParameterSource("id", columnId), String.class));
        service.linkColumn(owner, columnId, "42");
        // Version records come from the real mc_table_log rows, newest first.
        service.changeStatus(owner, tableId, "1");
        List<TableLog> versions = service.versions(owner, tableId, false);
        assertTrue(versions.size() >= 1);
        assertEquals(1, versions.get(0).version());
        assertEquals(403, status(() -> service.table(
            new Principal(11, tenant, "test-user", false, Set.of("mc:metadata:table:list"), "Bearer test",
                Long.toString(tenant)), tableId, false)));
    }

    @Test
    void releasedPageIsReadOnlyBehindItsOwnPermissions() {
        assertTrue(service.tables(releasedReader, new MetadataModels.TableQuery(null, null, null, 1, 10, null), true)
            .list().stream().anyMatch(row -> row.id().equals(String.valueOf(tableId))));
        assertEquals("dwd_released", service.table(releasedReader, tableId, true).tableName());
        assertEquals(1, service.columns(releasedReader, tableId, true).size());
        assertEquals(1, service.versions(releasedReader, tableId, true).size());
        // Unpublished tables are invisible on the released page.
        service.changeStatus(owner, tableId, "0");
        assertEquals(0, service.tables(releasedReader, new MetadataModels.TableQuery(null, null, null, 1, 10, null),
            true).total());
        assertEquals(404, status(() -> service.table(releasedReader, tableId, true)));
        // A caller without the released permission sees nothing on the released page.
        Principal latestOnly = new Principal(11, tenant, "test-user", false,
            Set.of("mc:metadata:table:list"), "Bearer test", Long.toString(tenant));
        assertEquals(403, status(() -> service.tables(latestOnly,
            new MetadataModels.TableQuery(null, null, null, 1, 10, null), true)));
        assertEquals(403, status(() -> service.linkColumn(releasedReader, columnId, "42")));
    }

    private String scalar(String sql, long id) {
        return jdbc.queryForObject(sql, new MapSqlParameterSource("id", id), String.class);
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
