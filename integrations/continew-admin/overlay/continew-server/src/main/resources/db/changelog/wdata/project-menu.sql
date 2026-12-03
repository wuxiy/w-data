-- liquibase formatted sql
-- changeset wdata:project-menu-001
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000001,'基础管理',0,1,'/basic','Basic','Layout','/basic/project','folder',false,false,false,NULL,1,1,1,NOW()),
(900000000000000002,'项目管理',900000000000000001,2,'/basic/project','BasicProject',NULL,NULL,'folder',false,false,false,NULL,1,1,1,NOW()),
(900000000000000003,'项目列表',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:list',1,1,1,NOW()),
(900000000000000004,'项目查询',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:query',2,1,1,NOW()),
(900000000000000005,'项目新增',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:add',3,1,1,NOW()),
(900000000000000006,'项目修改',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:edit',4,1,1,NOW()),
(900000000000000007,'项目删除',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:remove',5,1,1,NOW()),
(900000000000000008,'成员列表',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:projectUserRel:list',6,1,1,NOW()),
(900000000000000009,'添加成员',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:project:add',7,1,1,NOW()),
(900000000000000010,'移除成员',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:projectUserRel:remove',8,1,1,NOW());
