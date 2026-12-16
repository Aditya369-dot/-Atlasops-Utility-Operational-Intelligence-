"""Generate the reproducible AtlasOps V1 synthetic document corpus (fictional construction notes)."""

from __future__ import annotations

import csv
import json
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_ROOT / "data" / "synthetic" / "v1"
OUTPUT_DIR = PROJECT_ROOT / "data" / "documents" / "v1"
OUTPUT_FILE = OUTPUT_DIR / "documents.jsonl"
TARGET_WORK_ORDERS = {"WO-002176"}
SCOPE_LABEL = {"sitework": "sitework", "concrete": "concrete", "structural_steel": "structural steel", "mep": "MEP", "finishes": "finishes"}


def read_rows(name: str) -> list[dict[str, str]]:
    with (DATA_DIR / name).open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def build_documents() -> list[dict[str, str | None]]:
    work_orders = read_rows("work_orders.csv")
    assets = {row["asset_id"]: row for row in read_rows("equipment.csv")}
    sites = {row["location_id"]: row["area_code"] for row in read_rows("job_sites.csv")}
    incidents_by_work_order: dict[str, list[dict[str, str]]] = {}
    for row in read_rows("site_incidents.csv"):
        if row["work_order_id"]:
            incidents_by_work_order.setdefault(row["work_order_id"], []).append(row)
    material_rows = read_rows("work_order_materials.csv")
    shortages = {
        row["work_order_id"]
        for row in material_rows
        if float(row["quantity_available_at_assignment"])
        < float(row["quantity_required"])
    }
    selected = work_orders[:35]
    selected.extend(
        row for row in work_orders
        if row["work_order_id"] in TARGET_WORK_ORDERS
        and row not in selected
    )
    selected = selected[:36]

    documents: list[dict[str, str | None]] = []
    for work_order in selected:
        asset = assets[work_order["asset_id"]]
        work_order_id = work_order["work_order_id"]
        asset_id = work_order["asset_id"]
        site = sites.get(work_order["location_id"], "the job site")
        scope = SCOPE_LABEL.get(asset["asset_type"], asset["asset_type"].replace("_", " "))
        labor_note = (
            "The superintendent's closeout noted crew hours beyond the original estimate."
            if float(work_order["actual_hours"]) > float(work_order["estimated_hours"])
            else "The superintendent's closeout noted crew hours stayed within the original estimate."
        )
        material_note = (
            "When the crew was assigned, at least one material line was short on site."
            if work_order_id in shortages
            else "No material shortage was recorded on site when the crew was assigned."
        )
        related = incidents_by_work_order.get(work_order_id, [])
        incident_text = (
            f"A {related[0]['incident_type'].replace('_', ' ')} was logged during this work. "
            "The review did not establish it as the direct cause of the cost variance; further review is required."
            if related
            else "No site incident was logged against this work order. The review did not identify an incident-related cause of the cost variance."
        )
        entries = (
            (
                "work_order_note",
                f"Synthetic closeout note for {work_order_id} at {site}",
                f"{labor_note} {material_note}",
            ),
            (
                "maintenance_note",
                f"Synthetic equipment condition note for {asset_id}",
                f"The equipment log for the {scope} scope at {site} recorded the assigned equipment in {asset['condition']} condition with {asset['failure_count']} prior breakdowns.",
            ),
            (
                "incident_note",
                f"Synthetic site incident review for {work_order_id}",
                incident_text,
            ),
        )
        for document_type, title, text in entries:
            documents.append({
                "document_id": f"DOC-{len(documents) + 1:04d}",
                "document_type": document_type,
                "work_order_id": work_order_id,
                "asset_id": asset_id,
                "title": title,
                "text": text,
            })

    guidance = (
        "Compare authoritative estimated and actual cost before attributing a cost overrun.",
        "Treat an ML probability as decision support and never as proof of a cause.",
        "Check labor variance when actual hours exceed the original estimate.",
        "Check on-site material availability at crew assignment before inferring a material delay.",
        "Distinguish an observed equipment condition from an inferred execution difficulty.",
        "Do not infer safety incidents when no incident evidence is supplied.",
        "Recommendations are review suggestions and require project manager approval.",
        "Use only evidence associated with the selected work order, job site or equipment.",
        "State uncertainty when records do not establish a direct operational cause.",
        "Prefer concise evidence summaries over copying full site notes.",
        "Verify that cited synthetic document identifiers were retrieved for the investigation.",
        "Escalate missing evidence for human review instead of inventing an explanation.",
    )
    for index, text in enumerate(guidance, start=1):
        documents.append({
            "document_id": f"DOC-{len(documents) + 1:04d}",
            "document_type": "sop_guidance",
            "work_order_id": None,
            "asset_id": None,
            "title": f"Synthetic investigation guidance {index:02d}",
            "text": text,
        })
    return documents


def main() -> None:
    documents = build_documents()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    with OUTPUT_FILE.open("w", encoding="utf-8", newline="\n") as handle:
        for document in documents:
            handle.write(json.dumps(document, separators=(",", ":")) + "\n")
    print(f"Synthetic documents generated: {len(documents)}")


if __name__ == "__main__":
    main()
