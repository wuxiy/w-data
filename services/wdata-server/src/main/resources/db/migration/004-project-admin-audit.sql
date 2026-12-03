-- Do not silently accept an older project whose owner has no active local admin membership.
-- Resolving an inconsistent historical owner requires an explicit administrative decision.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM att_project p
        WHERE p.del_flag = '0' AND NOT EXISTS (
            SELECT 1 FROM att_project_user_rel m
            JOIN wdata_project_member_role mr ON mr.tenant_id = m.tenant_id
                AND mr.project_id = m.project_id AND mr.member_id = m.id
            JOIN wdata_project_role r ON r.tenant_id = mr.tenant_id
                AND r.project_id = mr.project_id AND r.id = mr.role_id
            WHERE m.tenant_id = p.tenant_id AND m.project_id = p.id AND m.user_id = p.manager_id
                AND m.valid_flag = '1' AND m.del_flag = '0'
                AND r.is_system AND r.code = 'gly' AND r.status = '0'
        )
    ) THEN
        RAISE EXCEPTION 'Active project manager is missing an active local administrator role; repair before upgrade';
    END IF;
END $$;
