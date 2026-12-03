-- A DS project is a remote side effect. Persist the attempt before sending it.
CREATE TABLE wdata_scheduler_project (
    tenant_id BIGINT NOT NULL,
    project_id BIGINT NOT NULL,
    remote_key UUID NOT NULL DEFAULT gen_random_uuid(),
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'UNKNOWN', 'LINKED', 'FAILED', 'LEGACY')),
    target_id VARCHAR(64),
    attempt_id UUID,
    remote_code BIGINT,
    attempted_at TIMESTAMPTZ,
    checked_at TIMESTAMPTZ,
    reason VARCHAR(40),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, project_id),
    UNIQUE (remote_key),
    FOREIGN KEY (tenant_id, project_id) REFERENCES att_project (tenant_id, id) ON DELETE CASCADE,
    CHECK (
        (status IN ('PENDING', 'LEGACY') AND target_id IS NULL AND attempt_id IS NULL AND remote_code IS NULL)
        OR (status IN ('UNKNOWN', 'FAILED') AND target_id IS NOT NULL AND attempt_id IS NOT NULL AND remote_code IS NULL)
        OR (status = 'LINKED' AND target_id IS NOT NULL AND attempt_id IS NOT NULL
            AND remote_code IS NOT NULL AND remote_code > 0)
    )
);

CREATE UNIQUE INDEX wdata_scheduler_project_remote_uq
    ON wdata_scheduler_project (target_id, remote_code) WHERE remote_code IS NOT NULL;
CREATE INDEX wdata_scheduler_project_work_idx
    ON wdata_scheduler_project (status, checked_at, created_at) WHERE status IN ('PENDING', 'UNKNOWN');

-- A legacy code has no verified target or ownership marker and must not be recreated automatically.
INSERT INTO wdata_scheduler_project (tenant_id, project_id, status)
SELECT tenant_id, id, CASE WHEN code IS NULL THEN 'PENDING' ELSE 'LEGACY' END
FROM att_project WHERE del_flag = '0';
