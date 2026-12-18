package tech.wdata.asset;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.asset.AssetModels.Lineage;
import tech.wdata.asset.AssetModels.LineageHop;
import tech.wdata.asset.AssetModels.LineageTable;
import tech.wdata.asset.AssetModels.LineageTaskView;
import tech.wdata.datasource.DatasourceService;
import tech.wdata.datasource.DatasourceService.LineageNode;
import tech.wdata.linkage.LineageEnd;
import tech.wdata.linkage.LineageLinks;
import tech.wdata.linkage.LineageRegistration;
import tech.wdata.linkage.LineageTask;
import tech.wdata.security.IdentityClient.Principal;

import static tech.wdata.asset.AssetSupport.args;
import static tech.wdata.asset.AssetSupport.bad;

/**
 * Lineage storage: one {@code lineage_edge} row per (task, source table, target table). Implements
 * the registration contract a task domain calls without importing this package, and answers the
 * one-hop question for an asset's table. Node identities come from the datasource domain, so the
 * registering side and the querying side cannot build them differently.
 */
@Service
public class LineageService implements LineageLinks {
    private static final int MAX_ENDS = 200;
    private static final Set<String> TASK_TYPES = Set.of("1", "2", "3", "4");
    private static final String EDGE_COLUMNS = "source_datasource_name, source_datasource_type, source_database_name, "
        + "source_schema_name, source_table_name, target_datasource_name, target_datasource_type, "
        + "target_database_name, target_schema_name, target_table_name, task_code, task_name, task_type";
    private static final RowMapper<LineageEdgeRow> EDGE = (rs, row) -> new LineageEdgeRow(
        rs.getString("source_datasource_name"), rs.getString("source_datasource_type"),
        rs.getString("source_database_name"), rs.getString("source_schema_name"), rs.getString("source_table_name"),
        rs.getString("target_datasource_name"), rs.getString("target_datasource_type"),
        rs.getString("target_database_name"), rs.getString("target_schema_name"), rs.getString("target_table_name"),
        rs.getString("task_code"), rs.getString("task_name"), rs.getString("task_type"));

    private record LineageEdgeRow(String sourceName, String sourceType, String sourceDatabase, String sourceSchema,
        String sourceTable, String targetName, String targetType, String targetDatabase, String targetSchema,
        String targetTable, String taskCode, String taskName, String taskType) {

        LineageTable source() {
            return new LineageTable(sourceName, sourceType, sourceDatabase, sourceSchema, sourceTable);
        }

        LineageTable target() {
            return new LineageTable(targetName, targetType, targetDatabase, targetSchema, targetTable);
        }

        LineageTaskView task() {
            return new LineageTaskView(taskCode, taskName, taskType);
        }
    }

    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final DatasourceService datasources;
    private final AssetService assets;

    public LineageService(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions,
        DatasourceService datasources, AssetService assets) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.datasources = datasources;
        this.assets = assets;
    }

    @Override
    public void register(LineageRegistration registration) {
        requireValid(registration);
        // Every identity is resolved before the first write, so a refused end fails the whole registration.
        List<LineageNode> sources = resolve(registration.tenantId(), registration.sources());
        List<LineageNode> targets = resolve(registration.tenantId(), registration.targets());
        transactions.executeWithoutResult(status -> {
            for (LineageNode source : sources) {
                for (LineageNode target : targets) {
                    writeEdge(registration.tenantId(), registration.task(), source, target);
                }
            }
        });
    }

    private static void requireValid(LineageRegistration registration) {
        LineageTask task = registration == null ? null : registration.task();
        if (registration == null || registration.tenantId() <= 0 || task == null
            || registration.sources() == null || registration.sources().isEmpty()
            || registration.targets() == null || registration.targets().isEmpty()
            || registration.sources().size() > MAX_ENDS || registration.targets().size() > MAX_ENDS
            || task.code() == null || task.code().isBlank() || task.code().length() > 64
            || (task.name() != null && task.name().length() > 128)
            || task.type() == null || !TASK_TYPES.contains(task.type())) {
            throw bad("血缘登记无效");
        }
    }

    private List<LineageNode> resolve(long tenantId, List<LineageEnd> ends) {
        List<LineageNode> nodes = new ArrayList<>(ends.size());
        for (LineageEnd end : ends) {
            if (end == null || end.datasourceId() <= 0 || end.projectId() <= 0) throw bad("血缘登记无效");
            nodes.add(datasources.lineageNodeInternal(tenantId, end.datasourceId(), end.projectId(), end.table()));
        }
        return nodes;
    }

    /** The same pair for the same task stays one row; re-registering refreshes the stored labels and revives a retired row. */
    private void writeEdge(long tenantId, LineageTask task, LineageNode source, LineageNode target) {
        MapSqlParameterSource args = new MapSqlParameterSource("tenant", tenantId)
            .addValue("sourceNode", source.nodeId()).addValue("targetNode", target.nodeId())
            .addValue("sourceName", source.datasourceName()).addValue("sourceType", source.datasourceType())
            .addValue("sourceDatabase", source.database()).addValue("sourceSchema", source.schema())
            .addValue("sourceTable", source.table())
            .addValue("targetName", target.datasourceName()).addValue("targetType", target.datasourceType())
            .addValue("targetDatabase", target.database()).addValue("targetSchema", target.schema())
            .addValue("targetTable", target.table())
            .addValue("taskCode", task.code()).addValue("taskName", task.name()).addValue("taskType", task.type());
        jdbc.update("INSERT INTO lineage_edge (tenant_id, source_node_id, target_node_id, "
            + "source_datasource_name, source_datasource_type, source_database_name, source_schema_name, "
            + "source_table_name, target_datasource_name, target_datasource_type, target_database_name, "
            + "target_schema_name, target_table_name, task_code, task_name, task_type, "
            + "create_by, creator_id, update_by, updater_id) VALUES (:tenant, :sourceNode, :targetNode, "
            + ":sourceName, :sourceType, :sourceDatabase, :sourceSchema, :sourceTable, :targetName, "
            + ":targetType, :targetDatabase, :targetSchema, :targetTable, :taskCode, :taskName, :taskType, "
            + "'system', 0, 'system', 0) ON CONFLICT (tenant_id, source_node_id, target_node_id, task_code) "
            + "DO UPDATE SET source_datasource_name = EXCLUDED.source_datasource_name, "
            + "source_datasource_type = EXCLUDED.source_datasource_type, "
            + "source_database_name = EXCLUDED.source_database_name, "
            + "source_schema_name = EXCLUDED.source_schema_name, "
            + "source_table_name = EXCLUDED.source_table_name, "
            + "target_datasource_name = EXCLUDED.target_datasource_name, "
            + "target_datasource_type = EXCLUDED.target_datasource_type, "
            + "target_database_name = EXCLUDED.target_database_name, "
            + "target_schema_name = EXCLUDED.target_schema_name, "
            + "target_table_name = EXCLUDED.target_table_name, task_name = EXCLUDED.task_name, "
            + "task_type = EXCLUDED.task_type, del_flag = '0', update_time = CURRENT_TIMESTAMP", args);
    }

    /** One hop each way for an asset's table; the caller passes the current project like every read. */
    public Lineage lineage(Principal principal, long assetId, long projectId) {
        AssetModels.Asset asset = assets.get(principal, assetId);
        LineageNode node = datasources.lineageNode(principal, projectId, Long.parseLong(asset.datasourceId()),
            asset.tableName());
        List<LineageHop> upstream = new ArrayList<>();
        for (LineageEdgeRow edge : edges(principal, "target_node_id", node.nodeId())) {
            upstream.add(new LineageHop(edge.task(), edge.source()));
        }
        List<LineageHop> downstream = new ArrayList<>();
        for (LineageEdgeRow edge : edges(principal, "source_node_id", node.nodeId())) {
            downstream.add(new LineageHop(edge.task(), edge.target()));
        }
        return new Lineage(new LineageTable(node.datasourceName(), node.datasourceType(), node.database(),
            node.schema(), node.table()), upstream, downstream);
    }

    private List<LineageEdgeRow> edges(Principal principal, String nodeColumn, String nodeId) {
        return jdbc.query("SELECT " + EDGE_COLUMNS + " FROM lineage_edge WHERE tenant_id=:tenant AND del_flag='0' "
            + "AND " + nodeColumn + "=:node ORDER BY task_code, id",
            args(principal).addValue("node", nodeId), EDGE);
    }
}
