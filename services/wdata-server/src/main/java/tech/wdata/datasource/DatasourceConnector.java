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
}
