create schema if not exists app;

create table if not exists app.ai_investigation_events (
    event_id varchar(36) primary key,
    investigation_id varchar(36) not null unique,
    work_order_id varchar(32) not null,
    created_at timestamptz not null default now(),
    success boolean not null,
    model varchar(120),
    input_tokens integer,
    output_tokens integer,
    total_tokens integer,
    retrieved_document_count integer not null default 0,
    rag_fallback_used boolean not null,
    latency_ms numeric,
    error_category varchar(120),
    exception_class varchar(120),
    upstream_http_status integer,
    upstream_error_type varchar(160),
    upstream_error_code varchar(160),
    upstream_error_param varchar(160),
    upstream_request_id varchar(200),
    incomplete_reason varchar(160)
);

create index if not exists idx_ai_events_investigation_id
    on app.ai_investigation_events (investigation_id);
create index if not exists idx_ai_events_work_order_id
    on app.ai_investigation_events (work_order_id);
create index if not exists idx_ai_events_created_at
    on app.ai_investigation_events (created_at);
