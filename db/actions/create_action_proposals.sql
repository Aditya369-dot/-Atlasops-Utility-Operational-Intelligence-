create table if not exists app.action_proposals (
    action_id varchar(36) primary key,
    work_order_id varchar(32) not null,
    action_type varchar(40) not null check (action_type in (
        'supervisor_review',
        'review_labor_booking',
        'review_material_shortage',
        'validate_estimate'
    )),
    title varchar(160) not null,
    description text not null,
    status varchar(16) not null default 'pending'
        check (status in ('pending', 'approved', 'rejected')),
    created_at timestamptz not null default now(),
    created_by varchar(80) not null,
    reviewed_at timestamptz,
    reviewed_by varchar(80),
    review_comment text,
    source varchar(40) not null
);
