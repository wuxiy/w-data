package tech.wdata.metadata;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import tech.wdata.datasource.DatasourceService.InternalTable;
import tech.wdata.datasource.DatasourceService.InternalTables;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;

/**
 * The per-database compare of one collection run: discovered tables and columns against the
 * metadata rows of {@code mc_table} / {@code mc_column}. New tables start at version 1 with one
 * 新增 table log; a changed table comment or any column change bumps the table version and writes
 * a 变更 table log plus one log per changed column; tables and columns that disappeared are
 * logically deleted with one 删除 log. The compare writes in one transaction per database.
 */
final class CollectionCompare {
    record Result(int total, int added, int updated, int deleted) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final long tenantId;
    private final long instanceId;

    CollectionCompare(NamedParameterJdbcTemplate jdbc, TransactionTemplate transactions, long tenantId,
        long instanceId) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.tenantId = tenantId;
        this.instanceId = instanceId;
    }

    Result compare(InternalTables source, long dbId) {
        String db = source.database();
        String schema = source.schema();
        List<Map<String, Object>> existing = jdbc.queryForList(
            "SELECT id, table_name, table_comment, version FROM mc_table WHERE tenant_id=:tenant AND db_id=:db "
                + "AND del_flag='0'", new MapSqlParameterSource("tenant", tenantId).addValue("db", dbId));
        Map<String, Map<String, Object>> byName = new HashMap<>();
        for (Map<String, Object> row : existing) {
            byName.put(String.valueOf(row.get("table_name")), row);
        }
        int[] counters = new int[4];
        transactions.executeWithoutResult(status -> {
            Set<String> discovered = new HashSet<>();
            for (InternalTable table : source.tables()) {
                discovered.add(table.name());
                Map<String, Object> current = byName.get(table.name());
                if (current == null) {
                    insertTable(source, dbId, db, schema, table);
                    counters[1]++;
                } else if (updateTable(source, dbId, db, schema, table, current)) {
                    counters[2]++;
                }
            }
            for (Map<String, Object> row : existing) {
                String name = String.valueOf(row.get("table_name"));
                if (!discovered.contains(name)) {
                    deleteTable(row, dbId, source.datasourceId(), db, schema);
                    counters[3]++;
                }
            }
        });
        return new Result(source.tables().size(), counters[1], counters[2], counters[3]);
    }

    private void insertTable(InternalTables source, long dbId, String db, String schema, InternalTable table) {
        long tableId = jdbc.queryForObject("INSERT INTO mc_table (tenant_id,db_id,datasource_id,table_name,"
            + "table_comment,db_name,schema_name,column_count,create_by,creator_id,update_by,updater_id) "
            + "VALUES (:tenant,:db,:ds,:name,:comment,:dbname,:schema,:count,'system',0,'system',0) RETURNING id",
            args().addValue("db", dbId).addValue("ds", source.datasourceId()).addValue("name", table.name())
                .addValue("comment", table.comment()).addValue("dbname", db).addValue("schema", schema)
                .addValue("count", table.columns().size()), Long.class);
        for (ColumnInfo column : table.columns()) {
            insertColumn(tableId, dbId, source.datasourceId(), column);
        }
        jdbc.update("INSERT INTO mc_table_log (tenant_id,table_id,version,db_id,datasource_id,instance_id,"
            + "table_name,table_comment,db_name,schema_name,update_type,update_msg,create_by,creator_id) "
            + "VALUES (:tenant,:table,1,:db,:ds,:instance,:name,:comment,:dbname,:schema,'新增',:msg,'system',0)",
            args().addValue("table", tableId).addValue("db", dbId).addValue("ds", source.datasourceId())
                .addValue("name", table.name()).addValue("comment", table.comment()).addValue("dbname", db)
                .addValue("schema", schema).addValue("msg", "发现新表，登记字段 " + table.columns().size() + " 个"));
    }

    private void insertColumn(long tableId, long dbId, long datasourceId, ColumnInfo column) {
        long columnId = jdbc.queryForObject("INSERT INTO mc_column (tenant_id,table_id,db_id,datasource_id,"
            + "column_name,column_comment,column_type,column_length,column_precision,column_scale,default_value,"
            + "pk_flag,nullable_flag,create_by,creator_id,update_by,updater_id) "
            + "VALUES (:tenant,:table,:db,:ds,:name,:comment,:type,:length,:precision,:scale,:default,:pk,:nullable,"
            + "'system',0,'system',0) RETURNING id", args().addValue("table", tableId).addValue("db", dbId)
            .addValue("ds", datasourceId).addValue("name", column.name()).addValue("comment", column.remarks())
            .addValue("type", column.type()).addValue("length", column.size()).addValue("precision", column.size())
            .addValue("scale", column.scale()).addValue("default", column.defaultValue())
            .addValue("pk", column.primaryKey() == null || !column.primaryKey() ? "0" : "1")
            .addValue("nullable", column.nullable() ? "1" : "0"), Long.class);
        jdbc.update("INSERT INTO mc_column_log (tenant_id,column_id,version,db_id,table_id,datasource_id,"
            + "column_name,column_comment,column_type,column_length,column_precision,column_scale,default_value,"
            + "pk_flag,nullable_flag,update_type,update_msg,create_by,creator_id) "
            + "VALUES (:tenant,:column,1,:db,:table,:ds,:name,:comment,:type,:length,:precision,:scale,:default,"
            + ":pk,:nullable,'新增','新表字段随表登记','system',0)", args().addValue("column", columnId)
            .addValue("db", dbId).addValue("table", tableId).addValue("ds", datasourceId)
            .addValue("name", column.name()).addValue("comment", column.remarks()).addValue("type", column.type())
            .addValue("length", column.size()).addValue("precision", column.size()).addValue("scale", column.scale())
            .addValue("default", column.defaultValue())
            .addValue("pk", column.primaryKey() == null || !column.primaryKey() ? "0" : "1")
            .addValue("nullable", column.nullable() ? "1" : "0"));
    }

    /** Returns whether anything changed; unchanged tables stay untouched and uncounted. */
    private boolean updateTable(InternalTables source, long dbId, String db, String schema, InternalTable table,
        Map<String, Object> current) {
        long tableId = ((Number) current.get("id")).longValue();
        long oldVersion = ((Number) current.get("version")).longValue();
        String oldComment = current.get("table_comment") == null ? "" : String.valueOf(current.get("table_comment"));
        String newComment = table.comment() == null ? "" : table.comment();
        List<Map<String, Object>> existingColumns = jdbc.queryForList(
            "SELECT id, db_id, table_id, datasource_id, column_name, column_comment, column_type, column_length, "
                + "column_precision, column_scale, default_value, pk_flag, nullable_flag, version FROM mc_column "
                + "WHERE tenant_id=:tenant AND table_id=:table AND del_flag='0'", args().addValue("table", tableId));
        Map<String, Map<String, Object>> columnsByName = new HashMap<>();
        for (Map<String, Object> row : existingColumns) {
            columnsByName.put(String.valueOf(row.get("column_name")), row);
        }
        boolean columnsChanged = false;
        Set<String> discoveredColumns = new HashSet<>();
        for (ColumnInfo column : table.columns()) {
            discoveredColumns.add(column.name());
            Map<String, Object> existingColumn = columnsByName.get(column.name());
            if (existingColumn == null) {
                insertColumn(tableId, dbId, source.datasourceId(), column);
                columnsChanged = true;
            } else if (columnDiffers(existingColumn, column)) {
                bumpColumn(existingColumn, column);
                columnsChanged = true;
            }
        }
        int[] deletedColumns = {0};
        for (Map<String, Object> row : existingColumns) {
            String name = String.valueOf(row.get("column_name"));
            if (!discoveredColumns.contains(name)) {
                deleteColumn(row);
                deletedColumns[0]++;
                columnsChanged = true;
            }
        }
        boolean commentChanged = !oldComment.equals(newComment);
        if (!commentChanged && !columnsChanged) return false;
        jdbc.update("UPDATE mc_table SET table_comment=:comment, column_count=:count, version=version+1, "
            + "update_by='system', updater_id=0, update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id",
            args().addValue("id", tableId).addValue("comment", table.comment())
                .addValue("count", table.columns().size()));
        String message = commentChanged ? "表注释有变化" + (columnsChanged ? "，字段有变化" : "")
            : "字段有变化（新增 " + countNew(table, columnsByName) + "，删除 " + deletedColumns[0] + "）";
        jdbc.update("INSERT INTO mc_table_log (tenant_id,table_id,version,db_id,datasource_id,instance_id,"
            + "table_name,table_comment,db_name,schema_name,update_type,update_msg,create_by,creator_id) "
            + "VALUES (:tenant,:table,:version,:db,:ds,:instance,:name,:comment,:dbname,:schema,'变更',:msg,'system',0)",
            args().addValue("table", tableId).addValue("version", oldVersion + 1).addValue("db", dbId)
                .addValue("ds", source.datasourceId()).addValue("name", table.name()).addValue("comment", table.comment())
                .addValue("dbname", db).addValue("schema", schema).addValue("msg", message));
        return true;
    }

    private int countNew(InternalTable table, Map<String, Map<String, Object>> existing) {
        int count = 0;
        for (ColumnInfo column : table.columns()) {
            if (!existing.containsKey(column.name())) count++;
        }
        return count;
    }

    private static boolean columnDiffers(Map<String, Object> existing, ColumnInfo column) {
        return !same(existing.get("column_comment"), column.remarks())
            || !same(existing.get("column_type"), column.type())
            || !same(existing.get("column_length"), column.size())
            || !same(existing.get("column_precision"), column.size())
            || !same(existing.get("column_scale"), column.scale())
            || !same(existing.get("default_value"), column.defaultValue())
            || !flagSame(existing.get("pk_flag"), column.primaryKey() != null && column.primaryKey())
            || !flagSame(existing.get("nullable_flag"), column.nullable());
    }

    private static boolean same(Object stored, Object discovered) {
        String left = stored == null ? "" : String.valueOf(stored);
        String right = discovered == null ? "" : String.valueOf(discovered);
        return left.equals(right);
    }

    private static boolean flagSame(Object stored, boolean discovered) {
        String left = stored == null ? "0" : String.valueOf(stored);
        return left.equals(discovered ? "1" : "0");
    }

    private void bumpColumn(Map<String, Object> existing, ColumnInfo column) {
        long columnId = ((Number) existing.get("id")).longValue();
        long version = ((Number) existing.get("version")).longValue();
        jdbc.update("UPDATE mc_column SET column_comment=:comment, column_type=:type, column_length=:length, "
            + "column_precision=:precision, column_scale=:scale, default_value=:default, pk_flag=:pk, "
            + "nullable_flag=:nullable, version=version+1, update_by='system', updater_id=0, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id",
            args().addValue("id", columnId).addValue("comment", column.remarks()).addValue("type", column.type())
                .addValue("length", column.size()).addValue("precision", column.size()).addValue("scale", column.scale())
                .addValue("default", column.defaultValue())
                .addValue("pk", column.primaryKey() != null && column.primaryKey() ? "1" : "0")
                .addValue("nullable", column.nullable() ? "1" : "0"));
        jdbc.update("INSERT INTO mc_column_log (tenant_id,column_id,version,db_id,table_id,datasource_id,"
            + "column_name,column_comment,column_type,column_length,column_precision,column_scale,default_value,"
            + "pk_flag,nullable_flag,update_type,update_msg,create_by,creator_id) "
            + "VALUES (:tenant,:column,:version,:db,:table,:ds,:name,:comment,:type,:length,:precision,:scale,"
            + ":default,:pk,:nullable,'变更','注释或类型等有变化','system',0)", args().addValue("column", columnId)
            .addValue("version", version + 1).addValue("db", existing.get("db_id")).addValue("table", existing.get("table_id"))
            .addValue("ds", existing.get("datasource_id")).addValue("name", column.name())
            .addValue("comment", column.remarks()).addValue("type", column.type()).addValue("length", column.size())
            .addValue("precision", column.size()).addValue("scale", column.scale())
            .addValue("default", column.defaultValue())
            .addValue("pk", column.primaryKey() != null && column.primaryKey() ? "1" : "0")
            .addValue("nullable", column.nullable() ? "1" : "0"));
    }

    private void deleteColumn(Map<String, Object> existing) {
        long columnId = ((Number) existing.get("id")).longValue();
        long version = ((Number) existing.get("version")).longValue();
        jdbc.update("UPDATE mc_column SET del_flag='1', update_by='system', updater_id=0, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id", args().addValue("id", columnId));
        jdbc.update("INSERT INTO mc_column_log (tenant_id,column_id,version,db_id,table_id,datasource_id,"
            + "column_name,update_type,update_msg,create_by,creator_id) "
            + "VALUES (:tenant,:column,:version,:db,:table,:ds,:name,'删除','字段已不存在，删除元数据','system',0)",
            args().addValue("column", columnId).addValue("version", version).addValue("db", existing.get("db_id"))
                .addValue("table", existing.get("table_id")).addValue("ds", existing.get("datasource_id"))
                .addValue("name", existing.get("column_name")));
    }

    private void deleteTable(Map<String, Object> current, long dbId, long datasourceId, String db, String schema) {
        long tableId = ((Number) current.get("id")).longValue();
        long version = ((Number) current.get("version")).longValue();
        String name = String.valueOf(current.get("table_name"));
        jdbc.update("UPDATE mc_table SET del_flag='1', update_by='system', updater_id=0, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND id=:id", args().addValue("id", tableId));
        jdbc.update("UPDATE mc_column SET del_flag='1', update_by='system', updater_id=0, "
            + "update_time=CURRENT_TIMESTAMP WHERE tenant_id=:tenant AND table_id=:table", args().addValue("table", tableId));
        jdbc.update("INSERT INTO mc_table_log (tenant_id,table_id,version,db_id,datasource_id,instance_id,"
            + "table_name,db_name,schema_name,update_type,update_msg,create_by,creator_id) "
            + "VALUES (:tenant,:table,:version,:db,:ds,:instance,:name,:dbname,:schema,'删除','表已不存在，删除元数据','system',0)",
            args().addValue("table", tableId).addValue("version", version).addValue("db", dbId)
                .addValue("ds", datasourceId).addValue("name", name).addValue("dbname", db)
                .addValue("schema", schema));
    }

    private MapSqlParameterSource args() {
        return new MapSqlParameterSource("tenant", tenantId).addValue("instance", instanceId);
    }
}
