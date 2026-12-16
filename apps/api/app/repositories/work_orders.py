from typing import Any

from sqlalchemy import text
from sqlalchemy.engine import Engine


class WorkOrderRepository:
    RISK_FEATURE_COLUMNS = {
        "work_type", "priority", "asset_type", "condition", "criticality",
        "experience_level", "failure_count", "asset_age_years",
        "maintenance_event_count", "incident_count", "estimated_hours",
        "estimated_cost", "material_shortage_flag", "shortage_line_count",
        "material_line_count", "subcontractor_contract_type",
        "pre_start_change_order_count", "pre_start_change_order_value_pct",
    }
    SORT_COLUMNS = {
        "cost_variance_pct": "cost_variance_pct",
        "actual_cost": "actual_cost",
        "estimated_cost": "estimated_cost",
        "work_order_id": "work_order_id",
    }
    SORT_ORDERS = {"asc": "asc", "desc": "desc"}

    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def get_investigation(self, work_order_id: str) -> dict[str, Any] | None:
        statement = text(
            """
            select
                work_order_id, work_type, priority, status, description,
                estimated_cost, committed_cost, actual_cost, cost_variance,
                cost_variance_pct, significant_cost_overrun,
                labor_cost, material_cost, contractor_cost, equipment_cost,
                other_cost, cost_record_total,
                estimated_hours, actual_hours, labor_variance_hours,
                labor_variance_pct, crew_name, experience_level,
                material_line_count, material_shortage_flag, shortage_line_count,
                asset_id, asset_type, condition, criticality, failure_count,
                asset_age_years, maintenance_event_count, incident_count,
                location_id, region, job_site_name,
                project_id, project_name,
                subcontractor_id, subcontractor_name, subcontractor_trade,
                subcontractor_contract_type,
                change_order_count, approved_change_order_count,
                approved_change_order_amount, pending_change_order_count,
                pending_change_order_amount, revised_budget
            from staging.mart_work_order_investigation
            where work_order_id = :work_order_id
            """
        )
        with self.engine.connect() as connection:
            record = connection.execute(
                statement, {"work_order_id": work_order_id}
            ).mappings().one_or_none()
        return dict(record) if record is not None else None

    def get_asset_history(self, asset_id: str) -> dict[str, Any] | None:
        statement = text(
            """
            select
                asset_id, asset_type, condition, criticality, failure_count,
                asset_age_years, maintenance_event_count, incident_count
            from staging.int_equipment_history
            where asset_id = :asset_id
            """
        )
        with self.engine.connect() as connection:
            record = connection.execute(
                statement, {"asset_id": asset_id}
            ).mappings().one_or_none()
        return dict(record) if record is not None else None

    def get_risk_features(
        self, work_order_id: str, feature_names: tuple[str, ...]
    ) -> dict[str, Any] | None:
        if set(feature_names) != self.RISK_FEATURE_COLUMNS:
            raise ValueError("Model feature contract is not allowed")
        columns = ", ".join(("work_order_id", *feature_names))
        statement = text(
            f"""
            select {columns}
            from staging.mart_work_order_investigation
            where work_order_id = :work_order_id
            """
        )
        with self.engine.connect() as connection:
            record = connection.execute(
                statement, {"work_order_id": work_order_id}
            ).mappings().one_or_none()
        return dict(record) if record is not None else None

    def get_tracking(self, work_order_id: str) -> list[dict[str, Any]] | None:
        with self.engine.connect() as connection:
            exists = connection.execute(
                text("select 1 from staging.stg_work_orders where work_order_id = :work_order_id"),
                {"work_order_id": work_order_id},
            ).scalar_one_or_none()
            if exists is None:
                return None
            records = connection.execute(text("""
                select snapshot_date, status, percent_complete, estimated_cost,
                    actual_cost_to_date, committed_cost_to_date,
                    cost_variance_pct_to_date, predicted_overrun_probability,
                    predicted_risk_band
                from staging.mart_work_order_tracking
                where work_order_id = :work_order_id
                order by snapshot_date asc
            """), {"work_order_id": work_order_id}).mappings().all()
        return [dict(record) for record in records]

    def list_work_orders(
        self,
        *,
        filters: dict[str, Any],
        sort_by: str,
        sort_order: str,
        limit: int,
        offset: int,
    ) -> tuple[list[dict[str, Any]], int]:
        clauses: list[str] = []
        parameters: dict[str, Any] = {}
        filter_columns = {
            "status": "status",
            "priority": "priority",
            "work_type": "work_type",
            "significant_cost_overrun": "significant_cost_overrun",
            "material_shortage_flag": "material_shortage_flag",
            "asset_condition": "condition",
            "crew_experience_level": "experience_level",
            "region": "region",
        }
        for parameter, column in filter_columns.items():
            value = filters.get(parameter)
            if value is not None:
                clauses.append(f"{column} = :{parameter}")
                parameters[parameter] = value

        if filters.get("min_cost_variance_pct") is not None:
            clauses.append("cost_variance_pct >= :min_cost_variance_pct")
            parameters["min_cost_variance_pct"] = filters["min_cost_variance_pct"]

        where_clause = f"where {' and '.join(clauses)}" if clauses else ""
        order_column = self.SORT_COLUMNS[sort_by]
        order_direction = self.SORT_ORDERS[sort_order]
        parameters.update({"limit": limit, "offset": offset})

        list_statement = text(
            f"""
            select
                work_order_id, work_type, priority, status, asset_id,
                asset_type, condition, crew_name, experience_level,
                estimated_cost, actual_cost, cost_variance, cost_variance_pct,
                significant_cost_overrun, material_shortage_flag,
                job_site_name, project_name
            from staging.mart_work_order_investigation
            {where_clause}
            order by {order_column} {order_direction}, work_order_id asc
            limit :limit offset :offset
            """
        )
        count_statement = text(
            f"""
            select count(*)
            from staging.mart_work_order_investigation
            {where_clause}
            """
        )

        with self.engine.connect() as connection:
            records = connection.execute(
                list_statement, parameters
            ).mappings().all()
            total_items = connection.execute(
                count_statement, parameters
            ).scalar_one()
        return [dict(record) for record in records], total_items

    def list_change_orders(self, work_order_id: str) -> list[dict[str, Any]] | None:
        with self.engine.connect() as connection:
            exists = connection.execute(
                text("select 1 from staging.stg_work_orders where work_order_id = :work_order_id"),
                {"work_order_id": work_order_id},
            ).scalar_one_or_none()
            if exists is None:
                return None
            records = connection.execute(text("""
                select change_order_id, work_order_id, project_id, amount, status,
                    reason, submitted_at, decided_at, description
                from staging.stg_change_orders
                where work_order_id = :work_order_id
                order by submitted_at asc, change_order_id asc
            """), {"work_order_id": work_order_id}).mappings().all()
        return [dict(record) for record in records]

    def get_summary(self) -> dict[str, Any]:
        statement = text(
            """
            select
                count(*) as total_work_orders,
                count(*) filter (where significant_cost_overrun)
                    as significant_overrun_count,
                coalesce(
                    avg(significant_cost_overrun::integer), 0
                ) as significant_overrun_pct,
                coalesce(sum(estimated_cost), 0) as total_estimated_cost,
                coalesce(sum(actual_cost), 0) as total_actual_cost,
                coalesce(sum(cost_variance), 0) as total_cost_variance,
                coalesce(avg(cost_variance_pct), 0)
                    as average_cost_variance_pct
            from staging.mart_work_order_investigation
            """
        )
        with self.engine.connect() as connection:
            record = connection.execute(statement).mappings().one()
        return dict(record)
