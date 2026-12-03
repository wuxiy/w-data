-- liquibase formatted sql
-- changeset wdata:project-role-menu-001
-- Grant these buttons explicitly to platform roles that should manage project roles.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000011,'分配成员角色',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:projectUserRel:edit',9,1,1,NOW()),
(900000000000000012,'项目角色列表',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:role:list',10,1,1,NOW()),
(900000000000000013,'项目角色查询',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:role:query',11,1,1,NOW()),
(900000000000000014,'项目角色新增',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:role:add',12,1,1,NOW()),
(900000000000000015,'项目角色修改',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:role:edit',13,1,1,NOW()),
(900000000000000016,'项目角色删除',900000000000000002,3,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'att:project:role:remove',14,1,1,NOW());

