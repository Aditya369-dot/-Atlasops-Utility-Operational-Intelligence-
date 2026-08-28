from typing import Any

from sqlalchemy import text
from sqlalchemy.engine import Engine


class ActionExecutionRepository:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def get_for_action(self, action_id: str) -> dict[str, Any] | None:
        with self.engine.connect() as connection:
            record = connection.execute(text("""
                select * from app.action_executions where action_id = :action_id
            """), {"action_id": action_id}).mappings().one_or_none()
        return dict(record) if record else None

    def create_pending(self, values: dict[str, Any]) -> dict[str, Any]:
        with self.engine.begin() as connection:
            record = connection.execute(text("""
                insert into app.action_executions (
                    execution_id, action_id, status, executed_by
                ) values (
                    :execution_id, :action_id, 'pending', :executed_by
                ) returning *
            """), values).mappings().one()
        return dict(record)

    def complete(self, execution_id: str, result_summary: str) -> dict[str, Any]:
        with self.engine.begin() as connection:
            record = connection.execute(text("""
                update app.action_executions
                set status = 'succeeded', completed_at = now(),
                    result_summary = :result_summary
                where execution_id = :execution_id and status = 'pending'
                returning *
            """), {
                "execution_id": execution_id, "result_summary": result_summary,
            }).mappings().one()
        return dict(record)
