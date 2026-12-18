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
