# AtlasOps V1 Data Model

> **Phase 2 table names.** The raw tables were renamed to construction terms: `raw.job_sites` (Location),
> `raw.equipment` (Asset), `raw.site_inspections` (MaintenanceEvent) and `raw.site_incidents` (Incident),
> with matching dbt models `stg_job_sites`, `stg_equipment`, `stg_site_inspections`, `stg_site_incidents`
> and `int_equipment_history`. Column names (`location_id`, `asset_id`, `maintenance_event_id`,
> `incident_id`) are unchanged so the API, model and MCP tools keep working. Phase 2 also adds
> `Project`, `ChangeOrder` and `Subcontractor` (sections below). All data is synthetic.

This model supports the synthetic V1 use case: investigating work orders at risk of significant cost overrun. All names, values, relationships, and rules are fictional and vendor-neutral.

## 1. Entity Definitions

### WorkOrder

**Purpose:** Represents a planned, active, or completed unit of operational work.  
**Primary key:** `work_order_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `work_order_id` | identifier | Yes | Unique and immutable |
| `asset_id` | identifier | Yes | References an existing `Asset` |
| `crew_id` | identifier | No | References an existing `Crew` when assigned |
| `location_id` | identifier | Yes | References an existing `Location` |
| `work_type` | controlled text | Yes | `punch_list`, `base_scope`, `rework`, or `change_order` |
| `priority` | controlled text | Yes | `low`, `normal`, `high`, or `urgent` |
| `status` | controlled text | Yes | `planned`, `scheduled`, `in_progress`, `completed`, or `cancelled` |
| `created_at` | timestamp | Yes | Not after `completed_at` |
| `scheduled_start` | timestamp | No | May be absent before scheduling |
| `completed_at` | timestamp | No | Required when status is `completed` |
| `estimated_hours` | decimal | Yes | Greater than or equal to zero |
| `actual_hours` | decimal | Yes | Greater than or equal to zero; defaults to zero |
| `estimated_cost` | decimal currency | Yes | Greater than zero |
| `committed_cost` | decimal currency | Yes | Greater than or equal to zero |
| `actual_cost` | decimal currency | Yes | Greater than or equal to zero |
| `description` | text | Yes | Synthetic operational summary |

`committed_cost` is the synthetic amount already obligated for approved labor, materials, or services but not necessarily fully paid. A work order belongs to one asset and location, may be assigned to one crew, has many cost records and incidents, and relates to materials through `WorkOrderMaterial`.

### WorkOrderSnapshot

**Purpose:** A reproducible point-in-time view of a work order for tracking and historical ML scoring.
**Grain:** One row per `work_order_id` and `snapshot_date` (normally 4–12 snapshots, approximately weekly during longer execution).

Snapshots store status, completion percentage, the fixed estimate, cumulative committed/actual cost and hours, and the material-shortage state known at that time. Completed final snapshots reconcile to authoritative work-order totals; active and planned orders never receive invented completion. Model results are stored separately in `raw.work_order_snapshot_predictions` and joined in `mart_work_order_tracking`.

### Asset

**Purpose:** Represents a synthetic scope package on a construction job, with the equipment assigned to it (the table keeps its original `asset` name).  
**Primary key:** `asset_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `asset_id` | identifier | Yes | Unique and immutable |
| `location_id` | identifier | Yes | References an existing `Location` |
| `asset_type` | controlled text | Yes | `sitework`, `concrete`, `structural_steel`, `mep`, or `finishes` |
| `manufacturer` | text | No | Fictional equipment rental company or company-owned fleet |
| `install_date` | date | No | Not in the future |
| `condition` | controlled text | Yes | `good`, `fair`, or `poor` |
| `criticality` | controlled text | Yes | `low`, `medium`, or `high` |
| `failure_count` | integer | Yes | Greater than or equal to zero |

An asset belongs to one location and has many work orders, maintenance events, and incidents.

### Crew

**Purpose:** Represents a synthetic work team without individual employee identities.  
**Primary key:** `crew_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `crew_id` | identifier | Yes | Unique and immutable |
| `crew_name` | text | Yes | Unique fictional team name |
| `region` | controlled text | Yes | Fictional operating region |
| `experience_level` | controlled text | Yes | `developing`, `experienced`, or `expert` |
| `active` | boolean | Yes | Indicates availability for assignment |

A crew may be assigned to many work orders; each work order has at most one assigned crew in V1.

### CostRecord

**Purpose:** Represents detailed synthetic cost activity for a work order.  
**Primary key:** `cost_record_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `cost_record_id` | identifier | Yes | Unique and immutable |
| `work_order_id` | identifier | Yes | References an existing `WorkOrder` |
| `cost_type` | controlled text | Yes | `labor`, `material`, `contractor`, `equipment`, or `other` |
| `amount` | decimal currency | Yes | Greater than or equal to zero |
| `recorded_at` | timestamp | Yes | Valid synthetic event time |
| `description` | text | No | Synthetic explanation of the activity |

A cost record belongs to exactly one work order. Cost records provide investigation detail; `WorkOrder.actual_cost` remains the authoritative V1 total.

### Material

**Purpose:** Represents a generic synthetic inventory item.  
**Primary key:** `material_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `material_id` | identifier | Yes | Unique and immutable |
| `material_name` | text | Yes | Fictional generic name |
| `material_category` | controlled text | Yes | `concrete_masonry`, `steel_rebar`, `electrical_plumbing`, or `lumber_drywall` |
| `unit_of_measure` | controlled text | Yes | `cubic_yard`, `ton`, `linear_foot`, or `sheet` |
| `active` | boolean | Yes | Indicates availability for new requirements |

A material may relate to many work orders through `WorkOrderMaterial`.

### WorkOrderMaterial

**Purpose:** Associates a material requirement and usage snapshot with a work order.  
**Primary key:** Composite of `work_order_id` and `material_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `work_order_id` | identifier | Yes | References an existing `WorkOrder` |
| `material_id` | identifier | Yes | References an existing `Material` |
| `quantity_required` | decimal | Yes | Greater than zero |
| `quantity_available_at_assignment` | decimal | Yes | Greater than or equal to zero |
| `quantity_used` | decimal | Yes | Greater than or equal to zero |
| `unit_cost` | decimal currency | Yes | Greater than or equal to zero; synthetic assignment-time cost |

Each work-order/material pair is unique. This entity resolves the many-to-many relationship between work orders and materials.

### MaintenanceEvent

**Purpose:** Represents prior synthetic site inspections and equipment service for a scope package.  
**Primary key:** `maintenance_event_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `maintenance_event_id` | identifier | Yes | Unique and immutable |
| `asset_id` | identifier | Yes | References an existing `Asset` |
| `event_type` | controlled text | Yes | `site_inspection`, `equipment_service`, or `equipment_repair` |
| `occurred_at` | timestamp | Yes | Not in the future |
| `duration_hours` | decimal | No | Greater than or equal to zero |
| `description` | text | Yes | Synthetic inspection or service summary |

A maintenance event belongs to exactly one asset. V1 does not model maintenance tasks or parts separately.

### Incident

**Purpose:** Represents a non-sensitive synthetic site incident or delay related to an asset and optionally a work order.  
**Primary key:** `incident_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `incident_id` | identifier | Yes | Unique and immutable |
| `asset_id` | identifier | Yes | References an existing `Asset` |
| `work_order_id` | identifier | No | References an existing `WorkOrder` when related |
| `incident_type` | controlled text | Yes | `equipment_breakdown`, `safety_incident`, `weather_delay`, or `rfi_delay` |
| `severity` | controlled text | Yes | `low`, `medium`, or `high` |
| `occurred_at` | timestamp | Yes | Valid synthetic event time |
| `resolved_at` | timestamp | No | Not before `occurred_at` |
| `description` | text | Yes | Fictional, non-sensitive summary |

An incident belongs to one asset and may relate to one work order. An asset and a work order may each have many incidents.

### Location

**Purpose:** Represents a fictional construction job site without real addresses, coordinates, facilities, or customer locations.  
**Primary key:** `location_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `location_id` | identifier | Yes | Unique and immutable |
| `region` | controlled text | Yes | `north`, `central`, `south`, or `coastal` |
| `area_code` | text | Yes | Unique fictional job-site name |
| `location_type` | controlled text | Yes | `commercial`, `residential`, or `industrial` |
| `active` | boolean | Yes | Indicates current fictional use |

A location has many assets and work orders.

### Project

**Purpose:** A synthetic construction contract on one job site (`raw.projects`). One project per job site in dataset v1.  
**Primary key:** `project_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `project_id` | identifier | Yes | `PRJ-001` … `PRJ-012` |
| `project_name` | text | Yes | The job-site name |
| `location_id` | identifier | Yes | References an existing `Location` |
| `client_name` | text | Yes | Fictional, labeled "(synthetic)" |
| `contract_type` | controlled text | Yes | `gmp`, `lump_sum`, or `cost_plus_fee` |
| `original_budget` | decimal | Yes | Sum of work-order estimates × 1.01–1.05 |
| `contract_value` | decimal | Yes | Original budget × 1.08–1.14 |
| `start_date`, `planned_finish_date` | date | Yes | Start on or before planned finish |
| `project_status` | controlled text | Yes | `active` or `closeout` |

A project has many work orders and change orders. Every work order carries `project_id`.

### ChangeOrder

**Purpose:** A synthetic request to change a work order's scope and price (`raw.change_orders`).  
**Primary key:** `change_order_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `change_order_id` | identifier | Yes | `CO-00001` … |
| `work_order_id` | identifier | Yes | References an existing `WorkOrder` |
| `project_id` | identifier | Yes | The work order's project |
| `amount` | decimal | Yes | Greater than zero |
| `status` | controlled text | Yes | `pending`, `approved`, or `rejected` |
| `reason` | controlled text | Yes | e.g. `owner_request`, `design_change`, `unforeseen_conditions` |
| `submitted_at` | timestamp | Yes | |
| `decided_at` | timestamp | No | Empty while pending |
| `description` | text | Yes | Fictional summary |

Dataset v1 has 2,135 change orders (1,638 approved, 379 rejected, 118 pending). "Pre-start" change orders are those submitted on or before the work order's scheduled start; only these may be used by the risk model.

### Subcontractor

**Purpose:** A synthetic trade partner (`raw.subcontractors`).  
**Primary key:** `subcontractor_id`

| Field | Type | Required | Constraints |
|---|---|---:|---|
| `subcontractor_id` | identifier | Yes | `SUB-001` … `SUB-016` |
| `subcontractor_name` | text | Yes | Fictional, labeled "(synthetic)" |
| `trade` | text | Yes | e.g. Steel erection, Electrical |
| `scope` | controlled text | Yes | The scope package type it works on |
| `contract_type` | controlled text | Yes | `lump_sum`, `unit_price`, or `time_and_materials` |
| `active` | boolean | Yes | |

`raw.work_orders.subcontractor_id` (optional) and `raw.cost_records.subcontractor_id` (optional, on subcontractor cost lines) reference it.

## 2. Relationship Diagram

```text
Location 1 --------< Asset 1 --------< MaintenanceEvent
   |                   |
   |                   +-------------< Incident >-------- 0..1 WorkOrder
   |                   |
   +--------< WorkOrder >------------- 0..1 Crew
                 |
                 +--------< CostRecord
                 |
                 +--------< WorkOrderMaterial >-------- Material
```

- `Location` 1 to many `Asset`; `Location` 1 to many `WorkOrder`.
- `Asset` 1 to many `WorkOrder`, `MaintenanceEvent`, and `Incident`.
- `Crew` 1 to many `WorkOrder`; assignment is optional on the work-order side.
- `WorkOrder` 1 to many `CostRecord` and zero to many `Incident`.
- `WorkOrder` many to many `Material` through `WorkOrderMaterial`.
- `Project` 1 to many `WorkOrder` and `ChangeOrder`; `Project` belongs to one `Location`.
- `WorkOrder` 1 to many `ChangeOrder`; `WorkOrder` 0..1 `Subcontractor`.

## 3. Business Rules

- Work-order cost variance: `actual_cost - estimated_cost`.
- Cost variance percentage: `(actual_cost - estimated_cost) / estimated_cost`.
- A work order is significantly over budget when `actual_cost > estimated_cost * 1.25`.
- `estimated_cost` must be greater than zero so the variance percentage is defined.
- `committed_cost` is the synthetic amount already obligated for approved labor, materials, or services but not necessarily fully paid.
- These are fictional AtlasOps rules and do not represent employer, customer, or industry-specific logic.

## 4. Derived Values

These values are not authoritative stored columns in V1. Backend services should calculate them deterministically from source fields.

| Value | Definition |
|---|---|
| `cost_variance` | `actual_cost - estimated_cost` |
| `cost_variance_pct` | `(actual_cost - estimated_cost) / estimated_cost` |
| `labor_variance_hours` | `actual_hours - estimated_hours` |
| `labor_variance_pct` | `(actual_hours - estimated_hours) / estimated_hours`; return unavailable when `estimated_hours` is zero |
| `significant_cost_overrun` | `actual_cost > estimated_cost * 1.25` |
| `revised_budget` (project) | `original_budget` + approved change-order amounts |
| `forecast_final_cost` (project) | Completed work orders at actual cost; open ones at the largest of committed, actual and estimate |
| `percent_complete` (project) | Estimate-weighted latest snapshot completion |
| `forecast_variance` (project) | `forecast_final_cost - revised_budget` (`mart_project_budget`) |

Historical scoring reuses the existing cost-overrun model. Static fields are work type, priority, asset type/condition/criticality, crew experience, subcontractor contract type, estimate, and asset age as of the snapshot. Change-order features count only change orders submitted on or before the earlier of the snapshot date and the scheduled start. Dynamic counts include only maintenance and incidents dated on or before the snapshot; shortage state/count comes from the snapshot. Final actual cost/hours, final outcome, future events, and future cost records are excluded. `final_overrun_outcome` in the tracking mart is retrospective evaluation-only and never supplied to the model.

`Current Cost Variance %` is `(actual_cost_to_date - estimated_cost) / estimated_cost`. It compares cumulative spend with the full approved estimate; it is not earned value and does not imply a planned cost curve. `Cost Burn %` is `actual_cost_to_date / estimated_cost`.

## 5. Synthetic Data Generation Principles

- Generate reproducible, explicitly fictional records with no real facilities, people, customers, addresses, coordinates, or identifiers.
- Create meaningful probabilistic patterns rather than independent randomness: older assets may have more maintenance events, and poor-condition assets may have higher failure counts.
- Allow material shortages to correlate with overruns and inexperienced crews to have modestly higher labor variance.
- Allow emergency work to have higher contractor or equipment costs.
- Change orders are deliberately more likely on jobs that overran. This makes pre-start change orders a planted signal, so model gains from them are illustrative, not evidence about real projects.
- Include noise, counterexamples, missing optional values, and overlapping causes so no risk outcome has one deterministic explanation.
- Document generation assumptions and preserve the seed and dataset version for repeatable evaluation.

## 6. V1 Exclusions

V1 does not model employees, customers, billing, purchasing systems, suppliers, inventory transactions, scheduling optimization, SCADA, GIS geometries, authentication, tenant or customer organizations, Palantir-specific fields, or AI embeddings. It includes no real or employer/proprietary data, schemas, code, screenshots, internal workflows, or business logic.
