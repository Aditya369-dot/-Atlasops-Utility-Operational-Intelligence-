from typing import Any

from sqlalchemy import text
from sqlalchemy.engine import Engine


class AIInvestigationEventRepository:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def record(self, values: dict[str, Any]) -> dict[str, Any]:
        with self.engine.begin() as connection:
            record = connection.execute(text("""
                insert into app.ai_investigation_events (
                    event_id, investigation_id, work_order_id, success, model,
                    input_tokens, output_tokens, total_tokens,
                    retrieved_document_count, rag_fallback_used, latency_ms,
                    error_category, exception_class, upstream_http_status,
                    upstream_error_type, upstream_error_code,
                    upstream_error_param, upstream_request_id, incomplete_reason
                ) values (
                    :event_id, :investigation_id, :work_order_id, :success, :model,
                    :input_tokens, :output_tokens, :total_tokens,
                    :retrieved_document_count, :rag_fallback_used, :latency_ms,
                    :error_category, :exception_class, :upstream_http_status,
                    :upstream_error_type, :upstream_error_code,
                    :upstream_error_param, :upstream_request_id, :incomplete_reason
                ) returning *
            """), values).mappings().one()
        return dict(record)

    def get(self, investigation_id: str) -> dict[str, Any] | None:
        with self.engine.connect() as connection:
            record = connection.execute(text("""
                select * from app.ai_investigation_events
                where investigation_id = :investigation_id
            """), {"investigation_id": investigation_id}).mappings().one_or_none()
        return dict(record) if record else None
