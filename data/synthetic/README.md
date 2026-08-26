# AtlasOps Synthetic Data

All records are fictional and synthetically generated for AtlasOps. They contain no real employer, utility, customer, facility, employee, asset, or operational information.

- Dataset version: `v1`
- Random seed: `42`
- Run: `python scripts/generate_synthetic_data.py`
- Output: `data/synthetic/v1/locations.csv`, `assets.csv`, `crews.csv`, `work_orders.csv`, `cost_records.csv`, `materials.csv`, `work_order_materials.csv`, `maintenance_events.csv`, and `incidents.csv`
- Approximate size: 12 locations, 500 assets, 40 crews, 5,000 work orders, 15,000–30,000 cost records, 100 materials, and naturally varying child records

Intentional probabilistic correlations include more failures and maintenance for older or poor-condition assets, higher costs for corrective and emergency work, modestly higher labor variance for developing crews, and increased overrun likelihood with material shortages. Noise, counterexamples, and overlapping causes prevent any factor from determining an outcome.
