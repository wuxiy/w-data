-- liquibase formatted sql
-- changeset wdata:datasource-menu-001
-- Grant these entries explicitly to platform roles that should manage data sources.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000017,'数据资产',0,1,'/asset','Asset','Layout','/asset/datasource','database',false,false,false,NULL,2,1,1,NOW()),
(900000000000000018,'数据连接',900000000000000017,2,'/asset/datasource','AssetDatasource',NULL,NULL,'database',false,false,false,NULL,1,1,1,NOW()),
(900000000000000019,'数据源列表',900000000000000018,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:dataSource:list',1,1,1,NOW()),
(900000000000000020,'数据源查询',900000000000000018,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:dataSource:query',2,1,1,NOW()),
(900000000000000021,'数据源新增',900000000000000018,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:dataSource:add',3,1,1,NOW()),
(900000000000000022,'数据源修改',900000000000000018,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:dataSource:edit',4,1,1,NOW()),
(900000000000000023,'数据源删除',900000000000000018,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:dataSource:remove',5,1,1,NOW()),
(900000000000000024,'数据源连接测试',900000000000000018,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:dataSource:test',6,1,1,NOW()),
(900000000000000025,'数据源项目分配',900000000000000018,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:dataSource:assign',7,1,1,NOW());
