create table if not exists app.action_executions (
    execution_id varchar(36) primary key,
    action_id varchar(36) not null unique
        references app.action_proposals(action_id),
    status varchar(16) not null
        check (status in ('pending', 'succeeded', 'failed')),
    started_at timestamptz not null default now(),
    completed_at timestamptz,
    executed_by varchar(80) not null,
    result_summary text,
    error_message text
);
