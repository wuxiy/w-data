-- liquibase formatted sql
-- changeset wdata:modeling-menu-001
-- Grant these entries explicitly to platform roles that should manage warehouse modeling.
INSERT INTO sys_menu (id,title,parent_id,type,path,name,component,redirect,icon,is_external,is_cache,is_hidden,permission,sort,status,create_user,create_time)
VALUES
(900000000000000030,'数据建模',0,1,'/modeling','Modeling','Layout',NULL,'layers',false,false,false,NULL,3,1,1,NOW());
