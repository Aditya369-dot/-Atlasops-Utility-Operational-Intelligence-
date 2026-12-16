# AtlasOps Synthetic Data

All records are fictional and synthetically generated for AtlasOps. They contain no real employer, contractor, customer, job site, employee, asset, or operational information.

- Dataset version: `v1`
- Random seed: `42`
- Run: `python scripts/generate_synthetic_data.py`
- Output: `data/synthetic/v1/job_sites.csv`, `equipment.csv`, `crews.csv`, `work_orders.csv`, `cost_records.csv`, `materials.csv`, `work_order_materials.csv`, `site_inspections.csv`, `site_incidents.csv`, `projects.csv`, `subcontractors.csv`, and `change_orders.csv`
- Approximate size: 12 job sites (locations), 500 scope packages with equipment (assets), 40 crews, 5,000 work orders, 15,000–30,000 cost records, 100 materials, 12 projects, 16 subcontractors, about 2,100 change orders, and naturally varying child records

Intentional probabilistic correlations include more breakdowns and service for older or poor-condition equipment, higher costs for rework and change-order work, modestly higher labor variance for developing crews, and increased overrun likelihood with material shortages. Noise, counterexamples, and overlapping causes prevent any factor from determining an outcome.

Phase 2 adds projects, subcontractors and change orders from a separate random stream (seed 42 + 1000), so every earlier value is unchanged. Change orders are intentionally more common on jobs that overran; the risk model's change-order features therefore benefit partly from a planted pattern. Client and subcontractor names carry a "(synthetic)" label.
