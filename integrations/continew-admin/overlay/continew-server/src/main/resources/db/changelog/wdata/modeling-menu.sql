-- liquibase formatted sql
-- changeset wdata:modeling-menu-001
-- Grant these entries explicitly to platform roles that should manage warehouse modeling.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000030,'数据建模',0,1,'/modeling','Modeling','Layout',NULL,'layers',false,false,false,NULL,3,1,1,NOW());

-- changeset wdata:modeling-menu-002
-- qData menus 2702 (数仓分层) and 2703-2708 (buttons). Export and import buttons are not seeded:
-- those qData endpoints are deliberately not migrated (no frontend callers in 1.6.11).
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000031,'数仓分层',900000000000000030,2,'/modeling/data-layer','ModelingDataLayer',NULL,NULL,'layers',false,false,false,NULL,1,1,1,NOW()),
(900000000000000032,'数仓分层列表',900000000000000031,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:dataLayer:list',1,1,1,NOW()),
(900000000000000033,'数仓分层查询',900000000000000031,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:dataLayer:query',2,1,1,NOW()),
(900000000000000034,'数仓分层新增',900000000000000031,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:dataLayer:add',3,1,1,NOW()),
(900000000000000035,'数仓分层修改',900000000000000031,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:dataLayer:edit',4,1,1,NOW()),
(900000000000000036,'数仓分层删除',900000000000000031,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:dataLayer:remove',5,1,1,NOW());

UPDATE sys_menu SET redirect='/modeling/data-layer' WHERE id=900000000000000030 AND redirect IS NULL;

-- changeset wdata:modeling-menu-003
-- qData menu 2716 (主题规划) and 2717-2722 (buttons). Export and import buttons are not seeded.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000037,'主题规划',900000000000000030,2,'/modeling/theme-domain','ModelingThemeDomain',NULL,NULL,'network',false,false,false,NULL,2,1,1,NOW()),
(900000000000000038,'主题规划列表',900000000000000037,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:themeDomain:list',1,1,1,NOW()),
(900000000000000039,'主题规划查询',900000000000000037,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:themeDomain:query',2,1,1,NOW()),
(900000000000000040,'主题规划新增',900000000000000037,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:themeDomain:add',3,1,1,NOW()),
(900000000000000041,'主题规划修改',900000000000000037,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:themeDomain:edit',4,1,1,NOW()),
(900000000000000042,'主题规划删除',900000000000000037,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:themeDomain:remove',5,1,1,NOW());

-- changeset wdata:modeling-menu-004
-- qData menu 2695 (数据分域) and 2696-2701 (buttons). Export and import buttons are not seeded.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000043,'数据分域',900000000000000030,2,'/modeling/data-domain','ModelingDataDomain',NULL,NULL,'box',false,false,false,NULL,3,1,1,NOW()),
(900000000000000044,'数据分域列表',900000000000000043,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:dataDomain:list',1,1,1,NOW()),
(900000000000000045,'数据分域查询',900000000000000043,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:dataDomain:query',2,1,1,NOW()),
(900000000000000046,'数据分域新增',900000000000000043,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:dataDomain:add',3,1,1,NOW()),
(900000000000000047,'数据分域修改',900000000000000043,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:dataDomain:edit',4,1,1,NOW()),
(900000000000000048,'数据分域删除',900000000000000043,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:dataDomain:remove',5,1,1,NOW());

-- changeset wdata:modeling-menu-005
-- The category tree is a w-data addition to this domain (owner ruling: not merged with the foundation
-- management categories), so it has no qData menu id.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000049,'类目管理',900000000000000030,2,'/modeling/category','ModelingCategory',NULL,NULL,'tags',false,false,false,NULL,4,1,1,NOW()),
(900000000000000050,'类目列表',900000000000000049,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:category:list',1,1,1,NOW()),
(900000000000000051,'类目查询',900000000000000049,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:category:query',2,1,1,NOW()),
(900000000000000052,'类目新增',900000000000000049,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:category:add',3,1,1,NOW()),
(900000000000000053,'类目修改',900000000000000049,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:category:edit',4,1,1,NOW()),
(900000000000000054,'类目删除',900000000000000049,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:category:remove',5,1,1,NOW());

-- changeset wdata:modeling-menu-006
-- qData menu 2750 (业务分类) and 2751-2756 (buttons). Export and import buttons are not seeded.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000055,'业务分类',900000000000000030,2,'/modeling/business-category','ModelingBusinessCategory',NULL,NULL,'boxes',false,false,false,NULL,5,1,1,NOW()),
(900000000000000056,'业务分类列表',900000000000000055,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:businesscategory:list',1,1,1,NOW()),
(900000000000000057,'业务分类查询',900000000000000055,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:businesscategory:query',2,1,1,NOW()),
(900000000000000058,'业务分类新增',900000000000000055,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:businesscategory:add',3,1,1,NOW()),
(900000000000000059,'业务分类修改',900000000000000055,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:businesscategory:edit',4,1,1,NOW()),
(900000000000000060,'业务分类删除',900000000000000055,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dm:businesscategory:remove',5,1,1,NOW());

-- changeset wdata:modeling-menu-007
-- qData menus 2315 (标准数据元) and 2316-2321 (buttons). qData's second entry 2771 (标准代码表) reuses the
-- same permission strings and the same page shape, so w-data keeps one entry with a type filter. Export and
-- import buttons are not seeded. The code dictionary and mapping endpoints of the hidden qData menus 2390
-- and 2383 carry no permission strings of their own: reading needs dp:dataElem:query, writing dp:dataElem:edit.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000061,'标准数据元',900000000000000030,2,'/modeling/data-element','ModelingDataElement',NULL,NULL,'book',false,false,false,NULL,6,1,1,NOW()),
(900000000000000062,'数据元列表',900000000000000061,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:dataElem:list',1,1,1,NOW()),
(900000000000000063,'数据元查询',900000000000000061,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:dataElem:query',2,1,1,NOW()),
(900000000000000064,'数据元新增',900000000000000061,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:dataElem:add',3,1,1,NOW()),
(900000000000000065,'数据元修改',900000000000000061,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:dataElem:edit',4,1,1,NOW()),
(900000000000000066,'数据元删除',900000000000000061,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:dataElem:remove',5,1,1,NOW());

-- changeset wdata:modeling-menu-008
-- qData menus 2675-2679 (标准检索, 国家标准, 行业标准, 地方标准, 团体标准) and their buttons are one page
-- with a kind filter, behind the permission strings dp:document:* (qData seeds no buttons for these menus).
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000067,'标准登记',900000000000000030,2,'/modeling/standard','ModelingStandard',NULL,NULL,'book',false,false,false,NULL,7,1,1,NOW()),
(900000000000000068,'标准列表',900000000000000067,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:document:list',1,1,1,NOW()),
(900000000000000069,'标准查询',900000000000000067,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:document:query',2,1,1,NOW()),
(900000000000000070,'标准新增',900000000000000067,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:document:add',3,1,1,NOW()),
(900000000000000071,'标准修改',900000000000000067,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:document:edit',4,1,1,NOW()),
(900000000000000072,'标准删除',900000000000000067,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:document:remove',5,1,1,NOW());

-- changeset wdata:modeling-menu-009
-- qData menus 2307 (创建模型) with buttons 2308-2313 and 2354 (逻辑模型属性信息) with buttons 2355-2360.
-- Both qData menus point at the same page, so w-data keeps one entry; the column buttons hang below it with
-- qData's own permission strings. Export and import buttons are not seeded.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000073,'逻辑模型',900000000000000030,2,'/modeling/model','ModelingModel',NULL,NULL,'table',false,false,false,NULL,8,1,1,NOW()),
(900000000000000074,'逻辑模型列表',900000000000000073,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:model:list',1,1,1,NOW()),
(900000000000000075,'逻辑模型查询',900000000000000073,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:model:query',2,1,1,NOW()),
(900000000000000076,'逻辑模型新增',900000000000000073,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:model:add',3,1,1,NOW()),
(900000000000000077,'逻辑模型修改',900000000000000073,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:model:edit',4,1,1,NOW()),
(900000000000000078,'逻辑模型删除',900000000000000073,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:model:remove',5,1,1,NOW()),
(900000000000000079,'模型字段列表',900000000000000073,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:model:modelcolumn:list',6,1,1,NOW()),
(900000000000000080,'模型字段查询',900000000000000073,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:model:modelcolumn:query',7,1,1,NOW()),
(900000000000000081,'模型字段新增',900000000000000073,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:model:modelcolumn:add',8,1,1,NOW()),
(900000000000000082,'模型字段修改',900000000000000073,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:model:modelcolumn:edit',9,1,1,NOW()),
(900000000000000083,'模型字段删除',900000000000000073,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:model:modelcolumn:remove',10,1,1,NOW());

-- changeset wdata:modeling-menu-010
-- qData menu 2731 (发布模型) carries no buttons in the seed; reading the records needs dp:releaseModel:list,
-- and starting, retrying and rechecking need dp:model:edit like every other write on a model.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000084,'发布模型',900000000000000030,2,'/modeling/materialization','ModelingMaterialization',NULL,NULL,'rocket',false,false,false,NULL,9,1,1,NOW()),
(900000000000000085,'发布模型列表',900000000000000084,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'dp:releaseModel:list',1,1,1,NOW());
