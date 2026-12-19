-- liquibase formatted sql
-- changeset wdata:governance-menu-001
-- Batch B slice 3: the governance top menu (qData 2723), metadata management (2724), collection
-- tasks (2725, buttons from mc/task/structured/*) and collection instances (2726, buttons from
-- mc/instance/structured/*). Only the latest-metadata menu carries permission strings in the qData
-- seed; the task and instance menus are seeded here in the same naming style (batch decision).
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000090,'数据治理',0,1,'/governance','Governance','Layout',NULL,'sjzl',false,false,false,NULL,4,1,1,NOW()),
(900000000000000091,'元数据管理',900000000000000090,1,'/governance/metadata','Metadata',NULL,NULL,NULL,false,false,false,NULL,1,1,1,NOW()),
(900000000000000092,'采集任务',900000000000000091,2,'/governance/collection/task','GovernanceCollectionTask',NULL,NULL,'folder-received',false,false,false,NULL,1,1,1,NOW()),
(900000000000000093,'采集任务列表',900000000000000092,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'mc:task:structured:list',1,1,1,NOW()),
(900000000000000094,'采集任务查询',900000000000000092,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'mc:task:structured:query',2,1,1,NOW()),
(900000000000000095,'采集任务新增',900000000000000092,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'mc:task:structured:add',3,1,1,NOW()),
(900000000000000096,'采集任务修改',900000000000000092,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'mc:task:structured:edit',4,1,1,NOW()),
(900000000000000097,'采集实例',900000000000000091,2,'/governance/collection/instance','GovernanceCollectionInstance',NULL,NULL,'history',false,false,false,NULL,2,1,1,NOW()),
(900000000000000098,'采集实例列表',900000000000000097,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'mc:instance:structured:list',1,1,1,NOW()),
(900000000000000099,'采集实例日志',900000000000000097,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'mc:instance:structured:log:view',2,1,1,NOW());

UPDATE sys_menu SET redirect='/governance/collection/task' WHERE id=900000000000000090 AND redirect IS NULL;
UPDATE sys_menu SET redirect='/governance/collection/task' WHERE id=900000000000000091 AND redirect IS NULL;

-- changeset wdata:governance-menu-002
-- Batch B slice 5: latest structured metadata (qData menu 2727 with buttons 2745-2749; the remove
-- button is not seeded because this batch ships no delete entry; the C menu itself carries list).
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000100,'最新元数据',900000000000000091,2,'/governance/metadata/latest','GovernanceMetadataLatest',NULL,NULL,'table',false,false,false,'mc:metadata:table:list',3,1,1,NOW()),
(900000000000000101,'最新元数据查询',900000000000000100,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'mc:metadata:table:query',1,1,1,NOW()),
(900000000000000102,'最新元数据新增',900000000000000100,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'mc:metadata:table:add',2,1,1,NOW()),
(900000000000000103,'最新元数据修改',900000000000000100,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'mc:metadata:table:edit',3,1,1,NOW()),
(900000000000000104,'最新元数据详情',900000000000000100,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'mc:metadata:table:detail',4,1,1,NOW());

-- changeset wdata:governance-menu-003
-- Batch B slice 6: released structured metadata (qData menu 2728; the qData seed gives this menu no
-- permission strings, w-data registers them in the md:released:structured naming style).
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000105,'定版元数据',900000000000000091,2,'/governance/metadata/released','GovernanceMetadataReleased',NULL,NULL,'lock',false,false,false,'md:released:structured:table:list',4,1,1,NOW()),
(900000000000000106,'定版元数据详情',900000000000000105,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'md:released:structured:table:detail',1,1,1,NOW());

-- changeset wdata:governance-menu-004
-- Batch B slice 7: the asset map under the existing 数据资产 menu (qData menu 2329 and buttons
-- 2330-2335; remove/export/import are not seeded: no delete entry, no import/export in this batch).
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000107,'资产地图',900000000000000017,2,'/asset/catalog','AssetCatalog',NULL,NULL,'icon-asset-map',false,false,false,'da:asset:list',1,1,1,NOW()),
(900000000000000108,'资产地图查询',900000000000000107,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:asset:query',1,1,1,NOW()),
(900000000000000109,'资产地图新增',900000000000000107,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:asset:add',2,1,1,NOW()),
(900000000000000110,'资产地图修改',900000000000000107,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:asset:edit',3,1,1,NOW());

-- changeset wdata:governance-menu-005
-- Batch B slice 9: data query (qData menu 2554). The asset column permissions (qData's hidden menu
-- 2322 with buttons 2323-2328) are registered as buttons under the asset map, as the modeling batch
-- did for its hidden menus: the column tab lives in the asset detail drawer, so no page row is seeded,
-- and the remove button is not seeded because this batch ships no delete entry.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000111,'数据查询',900000000000000017,2,'/asset/query','AssetQuery',NULL,NULL,'icon-data-query',false,false,false,'da:dataQuery:list',5,1,1,NOW()),
(900000000000000112,'数据资产字段列表',900000000000000107,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:assetColumn:list',4,1,1,NOW()),
(900000000000000113,'数据资产字段查询',900000000000000107,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:assetColumn:query',5,1,1,NOW()),
(900000000000000114,'数据资产字段修改',900000000000000107,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:assetColumn:edit',6,1,1,NOW());

-- changeset wdata:governance-menu-006
-- Batch B slice 11: data quality under the existing 数据资产 menu (qData's directory 2555 and menu
-- 2565 with buttons 2566-2571). The schedule button 2567 is not seeded (no scheduling in this batch)
-- and neither is the remove button 2568 (no delete entry).
UPDATE sys_menu SET sort=2 WHERE id=900000000000000107 AND sort=1;

INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000115,'数据质量',900000000000000017,1,'/asset/quality','AssetQuality',NULL,NULL,NULL,false,false,false,NULL,8,1,1,NOW()),
(900000000000000116,'数据质量任务',900000000000000115,2,'/asset/quality/task','AssetQualityTask',NULL,NULL,'icon-data-quality',false,false,false,'da:qualityTask:index',10,1,1,NOW()),
(900000000000000117,'数据质量任务执行一次',900000000000000116,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:qualityTask:once',1,1,1,NOW()),
(900000000000000118,'数据质量任务详情',900000000000000116,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:qualityTask:info',2,1,1,NOW()),
(900000000000000119,'数据质量任务修改',900000000000000116,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:qualityTask:edit',3,1,1,NOW()),
(900000000000000120,'数据质量任务新增',900000000000000116,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:qualityTask:add',4,1,1,NOW());

UPDATE sys_menu SET redirect='/asset/quality/task' WHERE id=900000000000000115 AND redirect IS NULL;

-- changeset wdata:governance-menu-007
-- Batch B slice 13: quality task logs (qData menu 2563 and its detail button 2564). The button's
-- permission string is dp:qualityLog:edit in the qData seed; it is registered under its own menu's
-- prefix as da:qualityLog:edit, which in w-data authorizes the remark and ignore writes.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000121,'质量任务日志',900000000000000115,2,'/asset/quality/log','AssetQualityLog',NULL,NULL,'history',false,false,false,'da:qualityLog:index',11,1,1,NOW()),
(900000000000000122,'质量任务日志详情',900000000000000121,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:qualityLog:edit',1,1,1,NOW());

-- changeset wdata:governance-menu-008
-- Batch B slice 14: the spot check of a quality task log. qData's seed has no permission string for
-- it; it is registered here in the same naming style as the log's own strings.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000123,'质量任务日志抽查',900000000000000121,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'da:qualityLog:spotCheck',2,1,1,NOW());
