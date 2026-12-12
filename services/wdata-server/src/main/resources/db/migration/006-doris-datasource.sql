ALTER TABLE da_datasource DROP CONSTRAINT da_datasource_datasource_type_check;
ALTER TABLE da_datasource ADD CONSTRAINT da_datasource_datasource_type_check
    CHECK (datasource_type IN ('PostgreSQL', 'Doris'));
ALTER TABLE da_datasource ADD CONSTRAINT da_datasource_doris_namespace_check
    CHECK (datasource_type <> 'Doris' OR datasource_config ->> 'dbname' = datasource_config ->> 'sid');
DROP INDEX da_datasource_active_connection_uq;
CREATE UNIQUE INDEX da_datasource_active_connection_uq
    ON da_datasource (tenant_id, datasource_type, lower(ip), port, (datasource_config ->> 'dbname'),
        (datasource_config ->> 'sid'), (datasource_config ->> 'username')) WHERE del_flag = '0';
