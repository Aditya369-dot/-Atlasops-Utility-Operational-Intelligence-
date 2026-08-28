from typing import Any

from sqlalchemy import text
from sqlalchemy.engine import Engine


class ActionProposalRepository:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def create(self, values: dict[str, Any]) -> dict[str, Any]:
        statement = text("""
            insert into app.action_proposals (
                action_id, work_order_id, action_type, title, description,
                created_by, source
            ) values (
                :action_id, :work_order_id, :action_type, :title, :description,
                :created_by, :source
            ) returning *
        """)
        with self.engine.begin() as connection:
            return dict(connection.execute(statement, values).mappings().one())

    def get(self, action_id: str) -> dict[str, Any] | None:
        with self.engine.connect() as connection:
            record = connection.execute(
                text("select * from app.action_proposals where action_id = :action_id"),
                {"action_id": action_id},
            ).mappings().one_or_none()
        return dict(record) if record else None

    def list_for_work_order(self, work_order_id: str) -> list[dict[str, Any]]:
        with self.engine.connect() as connection:
            records = connection.execute(text("""
                select
                    action_proposals.*,
                    case when action_executions.execution_id is null then null
                    else json_build_object(
                        'execution_id', action_executions.execution_id,
                        'action_id', action_executions.action_id,
                        'status', action_executions.status,
                        'started_at', action_executions.started_at,
                        'completed_at', action_executions.completed_at,
                        'executed_by', action_executions.executed_by,
                        'result_summary', action_executions.result_summary,
                        'error_message', action_executions.error_message
                    ) end as execution
                from app.action_proposals
                left join app.action_executions using (action_id)
                where action_proposals.work_order_id = :work_order_id
                order by action_proposals.created_at desc,
                    action_proposals.action_id desc
            """), {"work_order_id": work_order_id}).mappings().all()
        return [dict(record) for record in records]

    def decide(
        self, action_id: str, decision: str, reviewed_by: str,
        review_comment: str | None,
    ) -> dict[str, Any] | None:
        with self.engine.begin() as connection:
            record = connection.execute(text("""
                update app.action_proposals
                set status = :decision, reviewed_at = now(),
                    reviewed_by = :reviewed_by, review_comment = :review_comment
                where action_id = :action_id and status = 'pending'
                returning *
            """), {
                "action_id": action_id, "decision": decision,
                "reviewed_by": reviewed_by, "review_comment": review_comment,
            }).mappings().one_or_none()
        return dict(record) if record else None
