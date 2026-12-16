from typing import Any

from sqlalchemy import text
from sqlalchemy.engine import Engine


PROJECT_COLUMNS = """
    project_id, project_name, location_id, region, client_name, contract_type,
    project_status, start_date, planned_finish_date, contract_value,
    original_budget, approved_change_order_count, approved_change_order_amount,
    pending_change_order_count, pending_change_order_amount,
    rejected_change_order_count, revised_budget, work_order_count,
    open_work_order_count, overrun_work_order_count, estimated_cost_total,
    committed_cost, actual_cost_to_date, forecast_final_cost, percent_complete,
    forecast_variance, forecast_variance_pct
"""


class ProjectRepository:
    """Read-only queries for projects, change orders and subcontractors (synthetic)."""

    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def list_projects(self) -> list[dict[str, Any]]:
        statement = text(f"select {PROJECT_COLUMNS} from staging.mart_project_budget order by project_id")
        with self.engine.connect() as connection:
            return [dict(row) for row in connection.execute(statement).mappings().all()]

    def get_project(self, project_id: str) -> dict[str, Any] | None:
        statement = text(
            f"select {PROJECT_COLUMNS} from staging.mart_project_budget where project_id = :project_id"
        )
        with self.engine.connect() as connection:
            row = connection.execute(statement, {"project_id": project_id}).mappings().one_or_none()
        return dict(row) if row is not None else None

    def change_orders_by_reason(self, project_id: str) -> list[dict[str, Any]]:
        statement = text("""
            select reason,
                count(*) as change_order_count,
                coalesce(sum(amount) filter (where status = 'approved'), 0) as approved_amount,
                coalesce(sum(amount) filter (where status = 'pending'), 0) as pending_amount
            from staging.stg_change_orders
            where project_id = :project_id
            group by reason
            order by approved_amount desc, reason
        """)
        with self.engine.connect() as connection:
            return [dict(row) for row in connection.execute(statement, {"project_id": project_id}).mappings().all()]

    def recent_change_orders(self, project_id: str, limit: int = 10) -> list[dict[str, Any]]:
        statement = text("""
            select change_order_id, work_order_id, project_id, amount, status,
                reason, submitted_at, decided_at, description
            from staging.stg_change_orders
            where project_id = :project_id
            order by submitted_at desc, change_order_id desc
            limit :limit
        """)
        with self.engine.connect() as connection:
            return [dict(row) for row in connection.execute(statement, {"project_id": project_id, "limit": limit}).mappings().all()]

    def subcontractor_summary(self) -> list[dict[str, Any]]:
        statement = text("""
            select
                subcontractor_id, subcontractor_name,
                subcontractor_trade as trade, subcontractor_contract_type as contract_type,
                count(*) as work_order_count,
                coalesce(sum(contractor_cost), 0) as subcontractor_cost,
                count(*) filter (where significant_cost_overrun) as overrun_count,
                coalesce(avg(significant_cost_overrun::integer), 0) as overrun_rate,
                coalesce(avg(cost_variance_pct) filter (where actual_cost > 0), 0) as average_cost_variance_pct
            from staging.mart_work_order_investigation
            where subcontractor_id is not null
            group by subcontractor_id, subcontractor_name, subcontractor_trade, subcontractor_contract_type
            order by subcontractor_cost desc, subcontractor_id
        """)
        with self.engine.connect() as connection:
            return [dict(row) for row in connection.execute(statement).mappings().all()]
