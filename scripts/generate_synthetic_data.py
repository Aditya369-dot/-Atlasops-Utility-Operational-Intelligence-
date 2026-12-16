"""Generate the reproducible, entirely fictional AtlasOps V1 source dataset.

AtlasOps models a fictional general contractor: job sites, scope packages with the
equipment assigned to them, field crews, construction materials, inspections and
site incidents. Every record is synthetic.
"""

from __future__ import annotations

import csv
import random
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from statistics import mean


DATASET_VERSION = "v1"
RANDOM_SEED = 42
OUTPUT_DIR = Path(__file__).resolve().parents[1] / "data" / "synthetic" / DATASET_VERSION
REFERENCE_DATE = datetime(2026, 1, 1, 12, 0, 0)

COUNTS = {"locations": 12, "assets": 500, "crews": 40, "work_orders": 5_000, "materials": 100}
REGIONS = ("north", "central", "south", "coastal")
# Fictional job sites. Order matters: index i gets location type (i - 1) % 3 of
# (commercial, residential, industrial).
JOB_SITES = (
    "Riverbend Medical Office", "Harbor View Apartments", "Northgate Distribution Center",
    "Lakeside Retail Plaza", "Mill Street Lofts", "Westfield Logistics Hub",
    "Summit Lab Building", "Cedar Ridge Townhomes", "Eastline Cold Storage",
    "Bayfront Hotel", "Oak Hollow Senior Living", "Pine Valley Fabrication Shop",
)
# Scope packages on a job site. Each "asset" row is a scope package with the
# equipment assigned to it; condition, age and breakdowns describe that equipment.
SCOPES = ("sitework", "concrete", "structural_steel", "mep", "finishes")
SCOPE_LABEL = {"sitework": "sitework", "concrete": "concrete", "structural_steel": "structural steel", "mep": "MEP", "finishes": "finishes"}
EQUIPMENT_AGE_SCALE = 0.5  # equipment ages land between 0 and ~20 years
WORK_TYPES = ("punch_list", "base_scope", "rework", "change_order")
WORK_TYPE_PHRASE = {"punch_list": "punch-list work", "base_scope": "base-scope work", "rework": "rework", "change_order": "change-order work"}
MATERIAL_CATALOG = {
    "concrete_masonry": ("cubic_yard", ("Ready-mix concrete 4000 psi", "Ready-mix concrete 5000 psi", "CMU block 8 in", "Masonry grout", "Precast curb section", "Shotcrete mix")),
    "steel_rebar": ("ton", ("Rebar #4", "Rebar #5", "Wide-flange beam W12", "HSS column 6x6", "Steel deck 1.5 in", "Anchor bolt set")),
    "electrical_plumbing": ("linear_foot", ("EMT conduit 3/4 in", "PVC conduit 2 in", "Copper pipe 1 in", "PEX tubing 3/4 in", "Cast iron drain 4 in", "Fire sprinkler pipe 1 in")),
    "lumber_drywall": ("sheet", ("Drywall 5/8 in Type X", "Plywood sheathing 3/4 in", "OSB subfloor", "Cement board 1/2 in", "Acoustic ceiling panel", "Fiberglass insulation batt")),
}


def weighted_choice(rng: random.Random, choices: tuple[str, ...], weights: tuple[float, ...]) -> str:
    return rng.choices(choices, weights=weights, k=1)[0]


def random_datetime(rng: random.Random, start: datetime, end: datetime) -> datetime:
    seconds = max(0, int((end - start).total_seconds()))
    return start + timedelta(seconds=rng.randint(0, seconds))


def iso(value: datetime | date | None) -> str:
    if value is None:
        return ""
    return value.isoformat(timespec="seconds") if isinstance(value, datetime) else value.isoformat()


def money(value: float) -> str:
    return f"{max(0.0, value):.2f}"


def generate_locations() -> list[dict[str, object]]:
    location_types = ("commercial", "residential", "industrial")
    return [
        {
            "location_id": f"LOC-{index:03d}",
            "region": REGIONS[(index - 1) % len(REGIONS)],
            "area_code": JOB_SITES[index - 1],
            "location_type": location_types[(index - 1) % len(location_types)],
            "active": "true" if index != 12 else "false",
        }
        for index in range(1, COUNTS["locations"] + 1)
    ]


def to_equipment_timeline(moment: datetime) -> datetime:
    """Map a moment on the original draw range onto the compressed equipment timeline."""
    return REFERENCE_DATE - (REFERENCE_DATE - moment) * EQUIPMENT_AGE_SCALE


def generate_assets(rng: random.Random, locations: list[dict[str, object]]) -> list[dict[str, object]]:
    assets = []
    for index in range(1, COUNTS["assets"] + 1):
        install_date = date(1985, 1, 1) + timedelta(days=rng.randint(0, 37 * 365))
        age = (REFERENCE_DATE.date() - install_date).days / 365.25
        # Same random draws as before; the published in-service date is compressed so
        # equipment ages read like a contractor fleet (0-20 years).
        in_service = REFERENCE_DATE.date() - timedelta(days=round((REFERENCE_DATE.date() - install_date).days * EQUIPMENT_AGE_SCALE))
        poor_probability = min(0.08 + age * 0.012, 0.48)
        fair_probability = min(0.25 + age * 0.006, 0.48)
        roll = rng.random()
        condition = "poor" if roll < poor_probability else "fair" if roll < poor_probability + fair_probability else "good"
        failure_rate = 0.15 + age * 0.035 + {"good": 0.0, "fair": 0.7, "poor": 1.7}[condition]
        failure_count = max(0, round(rng.gauss(failure_rate, 1.2)))
        assets.append(
            {
                "asset_id": f"EQP-{index:06d}",
                "location_id": rng.choice(locations)["location_id"],
                "asset_type": weighted_choice(rng, SCOPES, (20, 25, 15, 25, 15)),
                "manufacturer": rng.choice(("Keystone Equipment Rental", "Summit Fleet Services", "Company-owned fleet", "")),
                "install_date": iso(in_service),
                "_install_date": iso(install_date),
                "condition": condition,
                "criticality": weighted_choice(rng, ("low", "medium", "high"), (25, 50, 25)),
                "failure_count": failure_count,
            }
        )
    return assets


def generate_crews() -> list[dict[str, object]]:
    levels = ("developing", "experienced", "expert")
    return [
        {
            "crew_id": f"CRW-{index:03d}",
            "crew_name": f"Field Crew {index:02d}",
            "region": REGIONS[(index - 1) % len(REGIONS)],
            "experience_level": levels[(index - 1) % len(levels)],
            "active": "false" if index in (39, 40) else "true",
        }
        for index in range(1, COUNTS["crews"] + 1)
    ]


def generate_materials(rng: random.Random) -> list[dict[str, object]]:
    categories = tuple(MATERIAL_CATALOG)
    materials = []
    for index in range(1, COUNTS["materials"] + 1):
        category = categories[(index - 1) % len(categories)]
        unit, names = MATERIAL_CATALOG[category]
        name = names[((index - 1) // len(categories)) % len(names)]
        materials.append(
            {
                "material_id": f"MAT-{index:03d}",
                "material_name": f"{name} (synthetic {index:03d})",
                "material_category": category,
                "unit_of_measure": unit,
                "active": "false" if index > 96 else "true",
                "_base_cost": round(rng.uniform(8, 950), 2),
            }
        )
    return materials


def cost_records_for_work_order(
    rng: random.Random,
    work_order_id: str,
    actual_cost: float,
    work_type: str,
    created_at: datetime,
    end_at: datetime,
    next_id: int,
) -> tuple[list[dict[str, object]], int]:
    if actual_cost == 0:
        return [], next_id

    categories = ["labor", "material", "other"]
    if work_type in ("rework", "change_order") or rng.random() < 0.20:
        categories.append("contractor")
    if work_type == "change_order" or rng.random() < 0.16:
        categories.append("equipment")

    base_weights = {"labor": 0.42, "material": 0.30, "contractor": 0.13, "equipment": 0.10, "other": 0.05}
    if work_type == "change_order":
        base_weights.update({"labor": 0.31, "material": 0.22, "contractor": 0.25, "equipment": 0.17})
    weights = [max(0.01, base_weights[category] * rng.uniform(0.7, 1.3)) for category in categories]
    total_weight = sum(weights)
    amounts = [round(actual_cost * value / total_weight, 2) for value in weights[:-1]]
    amounts.append(round(actual_cost - sum(amounts), 2))

    records = []
    for category, amount in zip(categories, amounts):
        records.append(
            {
                "cost_record_id": f"CST-{next_id:06d}",
                "work_order_id": work_order_id,
                "cost_type": category,
                "amount": money(amount),
                "recorded_at": iso(random_datetime(rng, created_at, end_at)),
                "description": f"Synthetic {category} cost activity",
            }
        )
        next_id += 1
    return records, next_id


def generate_work_orders(
    rng: random.Random,
    assets: list[dict[str, object]],
    crews: list[dict[str, object]],
    materials: list[dict[str, object]],
) -> tuple[list[dict[str, object]], list[dict[str, object]], list[dict[str, object]]]:
    work_orders = []
    cost_records = []
    work_order_materials = []
    next_cost_id = 1
    work_type_cost = {"punch_list": 0.65, "base_scope": 0.9, "rework": 1.25, "change_order": 1.75}
    hour_base = {"punch_list": 10, "base_scope": 22, "rework": 38, "change_order": 52}

    for index in range(1, COUNTS["work_orders"] + 1):
        work_order_id = f"WO-{index:06d}"
        asset = rng.choice(assets)
        crew = rng.choice(crews)
        work_type = weighted_choice(rng, ("punch_list", "base_scope", "rework", "change_order"), (24, 31, 35, 10))
        status = weighted_choice(rng, ("planned", "scheduled", "in_progress", "completed", "cancelled"), (6, 7, 10, 72, 5))
        priority = weighted_choice(rng, ("low", "normal", "high", "urgent"), (12, 50, 28, 10))
        created_at = random_datetime(rng, datetime(2023, 1, 1), datetime(2025, 10, 15))
        scheduled_start = None if status == "planned" and rng.random() < 0.70 else created_at + timedelta(days=rng.randint(1, 45))
        completed_at = None
        if status == "completed":
            completed_at = (scheduled_start or created_at) + timedelta(hours=rng.randint(3, 240))

        estimated_hours = max(1.0, rng.gauss(hour_base[work_type], hour_base[work_type] * 0.28))
        labor_factor = 1.0
        labor_factor += {"developing": 0.10, "experienced": 0.02, "expert": -0.04}[crew["experience_level"]]
        labor_factor += {"good": -0.02, "fair": 0.05, "poor": 0.13}[asset["condition"]]
        labor_factor += {"punch_list": -0.02, "base_scope": 0.0, "rework": 0.08, "change_order": 0.17}[work_type]
        labor_factor += rng.gauss(0, 0.18)
        full_actual_hours = max(0.5, estimated_hours * labor_factor)
        progress = {"planned": 0.0, "scheduled": rng.uniform(0.0, 0.12), "in_progress": rng.uniform(0.25, 0.8), "completed": 1.0, "cancelled": rng.uniform(0.0, 0.18)}[status]
        actual_hours = full_actual_hours * progress

        selected_materials = rng.sample(materials[:96], k=rng.randint(1, 4))
        material_estimate = 0.0
        shortage = False
        for material in selected_materials:
            required = rng.randint(1, 12) if material["unit_of_measure"] != "linear_foot" else rng.randint(10, 150)
            has_shortage = rng.random() < (0.24 if work_type == "change_order" else 0.14)
            available = rng.randint(0, required - 1) if has_shortage else rng.randint(required, max(required, round(required * 1.5)))
            shortage = shortage or has_shortage
            used = round(required * (progress if status != "completed" else rng.uniform(0.85, 1.15)), 2)
            unit_cost = float(material["_base_cost"]) * rng.uniform(0.92, 1.08)
            material_estimate += required * unit_cost
            work_order_materials.append(
                {
                    "work_order_id": work_order_id,
                    "material_id": material["material_id"],
                    "quantity_required": f"{required:.2f}",
                    "quantity_available_at_assignment": f"{available:.2f}",
                    "quantity_used": f"{max(0, used):.2f}",
                    "unit_cost": money(unit_cost),
                }
            )

        criticality_factor = {"low": 0.85, "medium": 1.0, "high": 1.28}[asset["criticality"]]
        estimated_cost = max(250.0, (estimated_hours * rng.uniform(75, 125) + material_estimate) * work_type_cost[work_type] * criticality_factor)
        cost_factor = 1.0
        cost_factor += {"punch_list": -0.06, "base_scope": 0.0, "rework": 0.12, "change_order": 0.28}[work_type]
        cost_factor += {"developing": 0.07, "experienced": 0.01, "expert": -0.03}[crew["experience_level"]]
        cost_factor += {"good": -0.02, "fair": 0.04, "poor": 0.11}[asset["condition"]]
        cost_factor += 0.13 if shortage else 0.0
        cost_factor += rng.gauss(0, 0.22)
        full_actual_cost = max(0.45 * estimated_cost, estimated_cost * cost_factor)
        actual_cost = round(full_actual_cost * progress, 2)
        committed_cost = round(max(actual_cost, estimated_cost * min(1.1, progress + rng.uniform(0.05, 0.35))), 2)
        if status == "planned":
            committed_cost = round(estimated_cost * rng.uniform(0.0, 0.2), 2)

        end_at = completed_at or min(REFERENCE_DATE, (scheduled_start or created_at) + timedelta(days=60))
        records, next_cost_id = cost_records_for_work_order(
            rng, work_order_id, actual_cost, work_type, created_at, max(created_at, end_at), next_cost_id
        )
        cost_records.extend(records)
        work_orders.append(
            {
                "work_order_id": work_order_id,
                "asset_id": asset["asset_id"],
                "crew_id": crew["crew_id"],
                "location_id": asset["location_id"],
                "work_type": work_type,
                "priority": priority,
                "status": status,
                "created_at": iso(created_at),
                "scheduled_start": iso(scheduled_start),
                "completed_at": iso(completed_at),
                "estimated_hours": f"{estimated_hours:.2f}",
                "actual_hours": f"{actual_hours:.2f}",
                "estimated_cost": money(estimated_cost),
                "committed_cost": money(committed_cost),
                "actual_cost": money(actual_cost),
                "description": f"Synthetic {WORK_TYPE_PHRASE[work_type]} · {SCOPE_LABEL[str(asset['asset_type'])]} scope",
            }
        )
    return work_orders, cost_records, work_order_materials


def generate_maintenance_events(rng: random.Random, assets: list[dict[str, object]]) -> list[dict[str, object]]:
    records = []
    for asset in assets:
        base = {"good": 1.2, "fair": 2.5, "poor": 4.2}[asset["condition"]]
        count = max(0, round(rng.gauss(base + int(asset["failure_count"]) * 0.25, 1.2)))
        start = datetime.fromisoformat(str(asset["_install_date"]))
        for _ in range(count):
            occurred_at = to_equipment_timeline(random_datetime(rng, start, REFERENCE_DATE))
            records.append(
                {
                    "maintenance_event_id": f"MNT-{len(records) + 1:06d}",
                    "asset_id": asset["asset_id"],
                    "event_type": (event_type := weighted_choice(rng, ("site_inspection", "equipment_service", "equipment_repair"), (35, 35, 30))),
                    "occurred_at": iso(occurred_at),
                    "duration_hours": f"{max(0.5, rng.gauss(7, 4)):.2f}",
                    "description": {"site_inspection": "Synthetic site safety and quality inspection", "equipment_service": "Synthetic scheduled equipment service", "equipment_repair": "Synthetic equipment repair after a breakdown"}[event_type],
                }
            )
    return records


def generate_incidents(
    rng: random.Random, assets: list[dict[str, object]], work_orders: list[dict[str, object]]
) -> list[dict[str, object]]:
    work_orders_by_asset: dict[str, list[dict[str, object]]] = defaultdict(list)
    for work_order in work_orders:
        work_orders_by_asset[str(work_order["asset_id"])].append(work_order)

    records = []
    for asset in assets:
        probability = {"good": 0.18, "fair": 0.36, "poor": 0.62}[asset["condition"]]
        count = rng.randint(1, 3) if rng.random() < probability else 0
        for _ in range(count):
            related = rng.choice(work_orders_by_asset[str(asset["asset_id"])]) if rng.random() < 0.60 else None
            start = datetime.fromisoformat(str(asset["_install_date"]))
            end = REFERENCE_DATE
            if related:
                start = datetime.fromisoformat(str(related["created_at"]))
                end = datetime.fromisoformat(str(related["completed_at"])) if related["completed_at"] else REFERENCE_DATE
            occurred_at = random_datetime(rng, start, end)
            if not related:
                occurred_at = to_equipment_timeline(occurred_at)
            resolved_at = None if rng.random() < 0.12 else min(REFERENCE_DATE, occurred_at + timedelta(hours=rng.randint(2, 240)))
            records.append(
                {
                    "incident_id": f"INC-{len(records) + 1:06d}",
                    "asset_id": asset["asset_id"],
                    "work_order_id": related["work_order_id"] if related else "",
                    "incident_type": (incident_type := weighted_choice(
                        rng, ("equipment_breakdown", "safety_incident", "weather_delay", "rfi_delay"), (35, 20, 20, 25)
                    )),
                    "severity": weighted_choice(rng, ("low", "medium", "high"), (50, 38, 12)),
                    "occurred_at": iso(occurred_at),
                    "resolved_at": iso(resolved_at),
                    "description": {"equipment_breakdown": "Synthetic equipment breakdown on site", "safety_incident": "Synthetic minor safety incident, reported and reviewed", "weather_delay": "Synthetic weather delay on site work", "rfi_delay": "Synthetic delay while waiting on an RFI answer"}[incident_type],
                }
            )
    return records


def generate_work_order_snapshots(
    rng: random.Random,
    work_orders: list[dict[str, object]],
    work_order_materials: list[dict[str, object]],
) -> list[dict[str, object]]:
    """Generate sparse, point-in-time operational history without future outcomes."""
    shortages = {
        str(row["work_order_id"])
        for row in work_order_materials
        if float(row["quantity_available_at_assignment"]) < float(row["quantity_required"])
    }
    snapshots: list[dict[str, object]] = []
    for work_order in work_orders:
        work_order_id = str(work_order["work_order_id"])
        created = datetime.fromisoformat(str(work_order["created_at"]))
        scheduled = datetime.fromisoformat(str(work_order["scheduled_start"])) if work_order["scheduled_start"] else created
        completed = datetime.fromisoformat(str(work_order["completed_at"])) if work_order["completed_at"] else None
        status = str(work_order["status"])
        if completed:
            end = completed
        elif status == "in_progress":
            end = min(REFERENCE_DATE, scheduled + timedelta(days=rng.randint(28, 70)))
        elif status == "scheduled":
            end = min(REFERENCE_DATE, scheduled)
        else:
            end = min(REFERENCE_DATE, created + timedelta(days=rng.randint(7, 28)))
        if end < created:
            end = created
        duration_days = max(1, (end.date() - created.date()).days)
        count = min(12, max(4, duration_days // 7 + 2))
        if status in ("planned", "cancelled"):
            count = 4
        dates = [created + (end - created) * index / (count - 1) for index in range(count)]
        final_cost = float(work_order["actual_cost"])
        final_hours = float(work_order["actual_hours"])
        final_committed = float(work_order["committed_cost"])
        estimate_cost = float(work_order["estimated_cost"])
        estimate_hours = float(work_order["estimated_hours"])
        emergency = work_order["work_type"] == "change_order"
        prior_progress = prior_cost = prior_hours = prior_committed = 0.0
        shortage_start = rng.uniform(0.2, 0.75) if work_order_id in shortages else 2.0
        for index, snapshot_at in enumerate(dates):
            fraction = index / (count - 1)
            if status == "completed" and index == count - 1:
                progress = 1.0
            else:
                curve = fraction ** (0.72 if emergency else rng.uniform(0.9, 1.15))
                progress = min(0.98, max(prior_progress, curve + rng.uniform(-0.035, 0.035)))
                if status == "planned":
                    progress = 0.0
                elif status == "scheduled":
                    progress = min(progress, 0.1)
                elif status == "cancelled":
                    progress = min(progress, 0.18)
            cost_signal = min(1.0, max(0.0, progress ** (1.18 if final_cost > estimate_cost * 1.25 else 0.95) + rng.uniform(-0.025, 0.025)))
            hour_signal = min(1.0, max(0.0, progress + rng.uniform(-0.04, 0.04)))
            actual_cost = final_cost if index == count - 1 else min(final_cost, max(prior_cost, final_cost * cost_signal))
            actual_hours = final_hours if index == count - 1 else min(final_hours, max(prior_hours, final_hours * hour_signal))
            committed_target = max(actual_cost, final_committed * min(1.0, progress + rng.uniform(0.08, 0.25)))
            committed = final_committed if index == count - 1 else min(final_committed, max(prior_committed, committed_target))
            if snapshot_at < scheduled:
                snapshot_status = "planned" if not work_order["scheduled_start"] else "scheduled"
            elif completed and index == count - 1:
                snapshot_status = "completed"
            elif status == "cancelled" and index == count - 1:
                snapshot_status = "cancelled"
            elif progress > 0:
                snapshot_status = "in_progress"
            else:
                snapshot_status = status
            shortage_visible = progress >= shortage_start
            snapshots.append({
                "snapshot_id": f"WOS-{len(snapshots) + 1:07d}",
                "work_order_id": work_order_id,
                "snapshot_date": iso(snapshot_at),
                "status_at_snapshot": snapshot_status,
                "percent_complete": f"{progress * 100:.2f}",
                "estimated_cost": money(estimate_cost),
                "committed_cost_to_date": money(committed),
                "actual_cost_to_date": money(actual_cost),
                "estimated_hours": f"{estimate_hours:.2f}",
                "actual_hours_to_date": f"{actual_hours:.2f}",
                "material_shortage_flag": "true" if shortage_visible else "false",
                "predicted_overrun_probability": "",
                "predicted_risk_band": "",
            })
            prior_progress, prior_cost, prior_hours, prior_committed = progress, actual_cost, actual_hours, committed
    return snapshots



# ---------------------------------------------------------------------------
# Construction layer (projects, subcontractors, change orders).
# Uses its own random stream so every number generated above stays identical.
# ---------------------------------------------------------------------------
CONSTRUCTION_SEED = RANDOM_SEED + 1000
FILE_NAMES = {"locations": "job_sites", "assets": "equipment", "maintenance_events": "site_inspections", "incidents": "site_incidents"}
PROJECT_CLIENTS = (
    "Riverbend Health Partners", "Harbor View Living LLC", "Northgate Industrial REIT", "Lakeside Retail Group",
    "Mill Street Development", "Westfield Logistics Partners", "Summit Research Campus", "Cedar Ridge Homes",
    "Eastline Food Logistics", "Bayfront Hospitality", "Oak Hollow Care Communities", "Pine Valley Manufacturing",
)
PROJECT_CONTRACT_TYPES = ("gmp", "lump_sum", "cost_plus_fee")
SUBCONTRACTOR_TRADES = {
    "sitework": (("Excavation & grading", "Granite Peak Excavation"), ("Paving & site drainage", "Blacktop Bros Paving"), ("Excavation & grading", "Redline Earthworks")),
    "concrete": (("Concrete formwork", "Solid Form Concrete"), ("Concrete finishing", "Smoothline Flatwork"), ("Concrete formwork", "Keystone Concrete Co")),
    "structural_steel": (("Steel erection", "Ironclad Erectors"), ("Miscellaneous metals", "Brightbeam Metals"), ("Steel erection", "Tall Timber & Steel")),
    "mep": (("Electrical", "Voltline Electric"), ("Plumbing", "Clearflow Plumbing"), ("HVAC", "Northwind Mechanical"), ("Fire protection", "Sentinel Fire Sprinkler")),
    "finishes": (("Drywall & framing", "Straightwall Interiors"), ("Painting", "Fresh Coat Painters"), ("Flooring", "Groundwork Flooring")),
}
CONTRACT_TYPES = ("lump_sum", "unit_price", "time_and_materials")
CHANGE_ORDER_REASONS_PRE = ("owner_request", "design_change")
CHANGE_ORDER_REASONS_POST = ("unforeseen_condition", "rfi_clarification", "owner_request", "design_change", "scope_gap")


def generate_subcontractors(rng: random.Random) -> list[dict[str, object]]:
    rows = []
    index = 1
    for scope in SCOPES:
        for trade, name in SUBCONTRACTOR_TRADES[scope]:
            rows.append({
                "subcontractor_id": f"SUB-{index:03d}",
                "subcontractor_name": f"{name} (synthetic)",
                "trade": trade,
                "scope": scope,
                "contract_type": weighted_choice(rng, CONTRACT_TYPES, (50, 25, 25)),
                "active": "true",
            })
            index += 1
    return rows


def assign_subcontractors(
    rng: random.Random,
    work_orders: list[dict[str, object]],
    cost_records: list[dict[str, object]],
    assets: list[dict[str, object]],
    subcontractors: list[dict[str, object]],
) -> None:
    """Give each work order at most one subcontractor and tag its subcontractor cost records."""
    scope_by_asset = {str(a["asset_id"]): str(a["asset_type"]) for a in assets}
    subs_by_scope: dict[str, list[str]] = defaultdict(list)
    for sub in subcontractors:
        subs_by_scope[str(sub["scope"])].append(str(sub["subcontractor_id"]))
    has_contractor = {str(r["work_order_id"]) for r in cost_records if r["cost_type"] == "contractor"}
    has_costs = {str(r["work_order_id"]) for r in cost_records}
    # Work orders with no costs yet (planned) get a subcontractor at the same rate as
    # costed work orders of the same type, so the field doesn't reveal status.
    rate: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for wo in work_orders:
        if str(wo["work_order_id"]) in has_costs:
            rate[str(wo["work_type"])][0] += str(wo["work_order_id"]) in has_contractor
            rate[str(wo["work_type"])][1] += 1
    for wo in work_orders:
        wo_id = str(wo["work_order_id"])
        scope = scope_by_asset[str(wo["asset_id"])]
        hits, total = rate[str(wo["work_type"])]
        gets_sub = wo_id in has_contractor or (wo_id not in has_costs and rng.random() < hits / max(1, total))
        wo["subcontractor_id"] = rng.choice(subs_by_scope[scope]) if gets_sub else ""
    sub_by_wo = {str(wo["work_order_id"]): wo["subcontractor_id"] for wo in work_orders}
    for record in cost_records:
        record["subcontractor_id"] = sub_by_wo[str(record["work_order_id"])] if record["cost_type"] == "contractor" else ""


def generate_change_orders(rng: random.Random, work_orders: list[dict[str, object]]) -> list[dict[str, object]]:
    """Synthetic change orders. Pre-start ones (design changes and owner requests made
    before the crew starts) are known at assignment time; the rest arrive during the work.
    The generator deliberately makes change orders more likely on jobs that overrun."""
    base_rate = {"change_order": 0.85, "rework": 0.30, "base_scope": 0.12, "punch_list": 0.04}
    rows = []
    index = 1
    for wo in work_orders:
        estimated = float(wo["estimated_cost"])
        actual = float(wo["actual_cost"])
        status = str(wo["status"])
        overrun = actual > estimated * 1.25
        created = datetime.fromisoformat(str(wo["created_at"]))
        start = datetime.fromisoformat(str(wo["scheduled_start"])) if wo["scheduled_start"] else created + timedelta(days=7)
        end = datetime.fromisoformat(str(wo["completed_at"])) if wo["completed_at"] else min(REFERENCE_DATE, start + timedelta(days=60))
        plans = []
        if rng.random() < base_rate[str(wo["work_type"])] * 0.45 + (0.12 if overrun else 0.0):
            plans.append("pre")
        if status != "planned" and rng.random() < base_rate[str(wo["work_type"])] * 0.7 + (0.30 if overrun else 0.0):
            plans.append("post")
            if rng.random() < 0.25:
                plans.append("post")
        for timing in plans:
            if timing == "pre":
                submitted = random_datetime(rng, created, max(created, start))
                reason = rng.choice(CHANGE_ORDER_REASONS_PRE)
                amount = estimated * rng.uniform(0.03, 0.14)
            else:
                submitted = random_datetime(rng, min(start, end), max(start, end))
                reason = rng.choice(CHANGE_ORDER_REASONS_POST)
                amount = (actual - estimated) * rng.uniform(0.25, 0.7) if overrun else estimated * rng.uniform(0.02, 0.10)
            if status == "completed" or (timing == "pre" and status != "planned"):
                co_status = weighted_choice(rng, ("approved", "rejected"), (80, 20))
            elif status == "planned":
                co_status = "pending"
            else:
                co_status = weighted_choice(rng, ("pending", "approved", "rejected"), (45, 45, 10))
            decided = "" if co_status == "pending" else iso(min(REFERENCE_DATE, submitted + timedelta(days=rng.randint(2, 21))))
            rows.append({
                "change_order_id": f"CO-{index:05d}",
                "work_order_id": wo["work_order_id"],
                "project_id": wo["project_id"],
                "amount": money(amount),
                "status": co_status,
                "reason": reason,
                "submitted_at": iso(submitted),
                "decided_at": decided,
                "description": f"Synthetic change order · {reason.replace('_', ' ')}",
            })
            index += 1
    return rows


def generate_projects(rng: random.Random, locations: list[dict[str, object]], work_orders: list[dict[str, object]]) -> list[dict[str, object]]:
    by_location: dict[str, list[dict[str, object]]] = defaultdict(list)
    for wo in work_orders:
        by_location[str(wo["location_id"])].append(wo)
    rows = []
    for index, location in enumerate(locations, start=1):
        orders = by_location[str(location["location_id"])]
        estimate_total = sum(float(wo["estimated_cost"]) for wo in orders)
        budget = round(estimate_total * rng.uniform(1.01, 1.05), -3)
        starts = [datetime.fromisoformat(str(wo["created_at"])) for wo in orders]
        finishes = [datetime.fromisoformat(str(wo["scheduled_start"] or wo["created_at"])) for wo in orders]
        rows.append({
            "project_id": f"PRJ-{index:03d}",
            "project_name": str(location["area_code"]),
            "location_id": location["location_id"],
            "client_name": f"{PROJECT_CLIENTS[index - 1]} (synthetic)",
            "contract_type": PROJECT_CONTRACT_TYPES[(index - 1) % len(PROJECT_CONTRACT_TYPES)],
            "original_budget": money(budget),
            "contract_value": money(round(budget * rng.uniform(1.08, 1.14), -3)),
            "start_date": iso(min(starts).date()),
            "planned_finish_date": iso((max(finishes) + timedelta(days=rng.randint(60, 120))).date()),
            "project_status": "closeout" if location["active"] == "false" else "active",
        })
    return rows


def add_construction_layer(data: dict[str, list[dict[str, object]]]) -> None:
    rng = random.Random(CONSTRUCTION_SEED)
    project_by_location = {str(loc["location_id"]): f"PRJ-{i:03d}" for i, loc in enumerate(data["locations"], start=1)}
    for wo in data["work_orders"]:
        wo["project_id"] = project_by_location[str(wo["location_id"])]
    data["subcontractors"] = generate_subcontractors(rng)
    assign_subcontractors(rng, data["work_orders"], data["cost_records"], data["assets"], data["subcontractors"])
    data["projects"] = generate_projects(rng, data["locations"], data["work_orders"])
    data["change_orders"] = generate_change_orders(rng, data["work_orders"])


def validate(data: dict[str, list[dict[str, object]]]) -> None:
    errors: list[str] = []

    def keys(name: str, field: str) -> set[str]:
        values = [str(row[field]) for row in data[name]]
        if len(values) != len(set(values)):
            errors.append(f"{name}.{field} contains duplicate primary keys")
        return set(values)

    location_ids = keys("locations", "location_id")
    asset_ids = keys("assets", "asset_id")
    crew_ids = keys("crews", "crew_id")
    work_order_ids = keys("work_orders", "work_order_id")
    material_ids = keys("materials", "material_id")
    keys("cost_records", "cost_record_id")
    keys("maintenance_events", "maintenance_event_id")
    keys("incidents", "incident_id")
    keys("work_order_snapshots", "snapshot_id")
    project_ids = keys("projects", "project_id")
    subcontractor_ids = keys("subcontractors", "subcontractor_id")
    keys("change_orders", "change_order_id")
    for row in data["work_orders"]:
        if row["project_id"] not in project_ids:
            errors.append(f"Work order {row['work_order_id']} has an unknown project")
        if row["subcontractor_id"] and row["subcontractor_id"] not in subcontractor_ids:
            errors.append(f"Work order {row['work_order_id']} has an unknown subcontractor")
    for row in data["change_orders"]:
        if row["work_order_id"] not in work_order_ids or row["project_id"] not in project_ids:
            errors.append(f"Change order {row['change_order_id']} has a broken reference")
        if float(row["amount"]) <= 0:
            errors.append(f"Change order {row['change_order_id']} has a non-positive amount")

    pairs = [(str(row["work_order_id"]), str(row["material_id"])) for row in data["work_order_materials"]]
    if len(pairs) != len(set(pairs)):
        errors.append("work_order_materials contains duplicate composite keys")

    asset_install = {str(row["asset_id"]): datetime.fromisoformat(str(row["install_date"])) for row in data["assets"]}
    work_order_map = {str(row["work_order_id"]): row for row in data["work_orders"]}
    costs_by_work_order: dict[str, float] = defaultdict(float)

    for asset in data["assets"]:
        if str(asset["location_id"]) not in location_ids:
            errors.append(f"Asset {asset['asset_id']} has an invalid location")
    for work_order in data["work_orders"]:
        work_order_id = str(work_order["work_order_id"])
        if str(work_order["asset_id"]) not in asset_ids or str(work_order["crew_id"]) not in crew_ids:
            errors.append(f"Work order {work_order_id} has an invalid asset or crew")
        if str(work_order["location_id"]) not in location_ids:
            errors.append(f"Work order {work_order_id} has an invalid location")
        estimated_cost = float(work_order["estimated_cost"])
        numeric_values = (estimated_cost, float(work_order["actual_cost"]), float(work_order["committed_cost"]), float(work_order["estimated_hours"]), float(work_order["actual_hours"]))
        if estimated_cost <= 0 or any(value < 0 for value in numeric_values):
            errors.append(f"Work order {work_order_id} has invalid cost or hour values")
        created_at = datetime.fromisoformat(str(work_order["created_at"]))
        if work_order["scheduled_start"] and datetime.fromisoformat(str(work_order["scheduled_start"])) < created_at:
            errors.append(f"Work order {work_order_id} is scheduled before creation")
        if work_order["status"] == "completed" and not work_order["completed_at"]:
            errors.append(f"Completed work order {work_order_id} has no completion timestamp")
        if work_order["completed_at"] and datetime.fromisoformat(str(work_order["completed_at"])) < created_at:
            errors.append(f"Work order {work_order_id} is completed before creation")

    for record in data["cost_records"]:
        work_order_id = str(record["work_order_id"])
        if work_order_id not in work_order_ids:
            errors.append(f"Cost record {record['cost_record_id']} has an invalid work order")
            continue
        amount = float(record["amount"])
        if amount < 0:
            errors.append(f"Cost record {record['cost_record_id']} has a negative amount")
        costs_by_work_order[work_order_id] += amount
        if datetime.fromisoformat(str(record["recorded_at"])) < datetime.fromisoformat(str(work_order_map[work_order_id]["created_at"])):
            errors.append(f"Cost record {record['cost_record_id']} predates its work order")

    for work_order in data["work_orders"]:
        work_order_id = str(work_order["work_order_id"])
        if abs(costs_by_work_order[work_order_id] - float(work_order["actual_cost"])) > 0.01:
            errors.append(f"Cost records do not reconcile for {work_order_id}")

    for row in data["work_order_materials"]:
        if str(row["work_order_id"]) not in work_order_ids or str(row["material_id"]) not in material_ids:
            errors.append("A work-order material row has an invalid foreign key")
        if float(row["quantity_required"]) <= 0 or min(float(row["quantity_available_at_assignment"]), float(row["quantity_used"]), float(row["unit_cost"])) < 0:
            errors.append("A work-order material row has an invalid quantity or cost")

    for event in data["maintenance_events"]:
        asset_id = str(event["asset_id"])
        if asset_id not in asset_ids or datetime.fromisoformat(str(event["occurred_at"])) < asset_install.get(asset_id, REFERENCE_DATE):
            errors.append(f"Maintenance event {event['maintenance_event_id']} has invalid asset or time")
    for incident in data["incidents"]:
        asset_id = str(incident["asset_id"])
        if asset_id not in asset_ids:
            errors.append(f"Incident {incident['incident_id']} has an invalid asset")
        if incident["work_order_id"] and str(incident["work_order_id"]) not in work_order_ids:
            errors.append(f"Incident {incident['incident_id']} has an invalid work order")
        occurred_at = datetime.fromisoformat(str(incident["occurred_at"]))
        if occurred_at < asset_install.get(asset_id, REFERENCE_DATE):
            errors.append(f"Incident {incident['incident_id']} predates its asset")
        if incident["resolved_at"] and datetime.fromisoformat(str(incident["resolved_at"])) < occurred_at:
            errors.append(f"Incident {incident['incident_id']} resolves before occurrence")

    snapshots_by_work_order: dict[str, list[dict[str, object]]] = defaultdict(list)
    for snapshot in data["work_order_snapshots"]:
        work_order_id = str(snapshot["work_order_id"])
        snapshots_by_work_order[work_order_id].append(snapshot)
        if work_order_id not in work_order_ids:
            errors.append(f"Snapshot {snapshot['snapshot_id']} has an invalid work order")
        numeric = [float(snapshot[field]) for field in ("percent_complete", "estimated_cost", "committed_cost_to_date", "actual_cost_to_date", "estimated_hours", "actual_hours_to_date")]
        if min(numeric) < 0:
            errors.append(f"Snapshot {snapshot['snapshot_id']} contains a negative value")
    for work_order_id, rows in snapshots_by_work_order.items():
        rows.sort(key=lambda row: str(row["snapshot_date"]))
        if len({str(row["snapshot_date"]) for row in rows}) != len(rows):
            errors.append(f"Snapshots for {work_order_id} contain duplicate dates")
        for field in ("percent_complete", "committed_cost_to_date", "actual_cost_to_date", "actual_hours_to_date"):
            values = [float(row[field]) for row in rows]
            if values != sorted(values):
                errors.append(f"Snapshots for {work_order_id} regress in {field}")
        work_order = work_order_map[work_order_id]
        if work_order["status"] == "completed":
            final = rows[-1]
            if final["status_at_snapshot"] != "completed" or abs(float(final["actual_cost_to_date"]) - float(work_order["actual_cost"])) > 0.01 or abs(float(final["actual_hours_to_date"]) - float(work_order["actual_hours"])) > 0.01:
                errors.append(f"Final snapshot does not reconcile for {work_order_id}")

    if errors:
        preview = "\n".join(f"- {error}" for error in errors[:20])
        raise ValueError(f"Synthetic data validation failed ({len(errors)} errors):\n{preview}")


def write_csv(name: str, rows: list[dict[str, object]]) -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    public_rows = [{key: value for key, value in row.items() if not key.startswith("_")} for row in rows]
    if not public_rows:
        raise ValueError(f"Cannot write empty dataset: {name}")
    with (OUTPUT_DIR / f"{FILE_NAMES.get(name, name)}.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(public_rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(public_rows)


def print_summary(data: dict[str, list[dict[str, object]]]) -> None:
    completed = [row for row in data["work_orders"] if row["status"] == "completed"]
    overrun_count = sum(float(row["actual_cost"]) > float(row["estimated_cost"]) * 1.25 for row in completed)
    shortages = {
        str(row["work_order_id"])
        for row in data["work_order_materials"]
        if float(row["quantity_available_at_assignment"]) < float(row["quantity_required"])
    }
    crews = {str(row["crew_id"]): str(row["experience_level"]) for row in data["crews"]}
    assets = {str(row["asset_id"]): str(row["condition"]) for row in data["assets"]}

    print(f"Generated AtlasOps synthetic dataset {DATASET_VERSION} with seed {RANDOM_SEED}")
    for name, rows in data.items():
        print(f"  {FILE_NAMES.get(name, name)}.csv: {len(rows):,} rows")
    print("Validation: passed")
    print(f"Completed work orders significantly over budget: {overrun_count / len(completed) * 100:.2f}%")

    dimensions = {
        "work_type": lambda row: str(row["work_type"]),
        "crew_experience_level": lambda row: crews[str(row["crew_id"])],
        "asset_condition": lambda row: assets[str(row["asset_id"])],
        "material_shortage": lambda row: "shortage" if str(row["work_order_id"]) in shortages else "no_shortage",
    }
    print("Average cost variance percentage for completed work orders:")
    for dimension, selector in dimensions.items():
        grouped: dict[str, list[float]] = defaultdict(list)
        for row in completed:
            grouped[selector(row)].append((float(row["actual_cost"]) - float(row["estimated_cost"])) / float(row["estimated_cost"]) * 100)
        values = ", ".join(f"{key}={mean(grouped[key]):.2f}%" for key in sorted(grouped))
        print(f"  {dimension}: {values}")


def main() -> None:
    rng = random.Random(RANDOM_SEED)
    locations = generate_locations()
    assets = generate_assets(rng, locations)
    crews = generate_crews()
    materials = generate_materials(rng)
    work_orders, cost_records, work_order_materials = generate_work_orders(rng, assets, crews, materials)
    data = {
        "locations": locations,
        "assets": assets,
        "crews": crews,
        "work_orders": work_orders,
        "cost_records": cost_records,
        "materials": materials,
        "work_order_materials": work_order_materials,
        "maintenance_events": generate_maintenance_events(rng, assets),
        "incidents": generate_incidents(rng, assets, work_orders),
    }
    data["work_order_snapshots"] = generate_work_order_snapshots(rng, work_orders, work_order_materials)
    add_construction_layer(data)
    validate(data)
    for name, rows in data.items():
        write_csv(name, rows)
    print_summary(data)


if __name__ == "__main__":
    main()
