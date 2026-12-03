-- liquibase formatted sql
-- changeset wdata:disable-snail-job-menu-001
-- Preserve role and package relationships; disable only the unchanged upstream entries.
UPDATE sys_menu AS menu SET status = 2
FROM (VALUES
    (8000, '/schedule', NULL),
    (8010, '/schedule/job', NULL),
    (8011, NULL, 'schedule:job:list'),
    (8012, NULL, 'schedule:job:get'),
    (8013, NULL, 'schedule:job:create'),
    (8014, NULL, 'schedule:job:update'),
    (8015, NULL, 'schedule:job:delete'),
    (8016, NULL, 'schedule:job:trigger'),
    (8020, '/schedule/log', NULL),
    (8021, NULL, 'schedule:log:list'),
    (8022, NULL, 'schedule:log:stop'),
    (8023, NULL, 'schedule:log:retry')
) AS upstream(id, path, permission)
WHERE menu.id = upstream.id
  AND menu.path IS NOT DISTINCT FROM upstream.path
  AND menu.permission IS NOT DISTINCT FROM upstream.permission
  AND menu.deleted = 0
  AND menu.status = 1;
