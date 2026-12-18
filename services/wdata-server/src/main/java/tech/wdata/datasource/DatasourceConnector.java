package tech.wdata.datasource;

import java.util.List;
import tech.wdata.datasource.PgDatasourceConnector.ColumnInfo;
import tech.wdata.datasource.PgDatasourceConnector.ConnectionInfo;
import tech.wdata.datasource.PgDatasourceConnector.TableInfo;

interface DatasourceConnector {
    void test(ConnectionInfo info, String password);
    List<String> schemas(ConnectionInfo info, String password);
    List<TableInfo> tables(ConnectionInfo info, String password, String schema);
    List<ColumnInfo> columns(ConnectionInfo info, String password, String schema, String table);

    /** One read-only query for another domain; PostgreSQL also pins the session schema. */
    default SelectExecution executeSelect(ConnectionInfo info, String password, String schema, String statement,
        int maxRows) {
        throw new org.springframework.web.server.ResponseStatusException(
            org.springframework.http.HttpStatus.BAD_REQUEST, "数据源类型不支持只读查询");
    }

    /** Only Doris carries tables over from a model; every other type refuses. */
    default DorisDatasourceConnector.Execution executeCreateTable(ConnectionInfo info, String password, String ddl) {
        throw new org.springframework.web.server.ResponseStatusException(
            org.springframework.http.HttpStatus.BAD_REQUEST, "只有 Doris 数据源可以执行建表");
    }
}
