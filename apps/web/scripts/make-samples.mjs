// Generates the synthetic sample files offered on the Business Brain page. Run: npm run samples
import { writeFileSync } from "node:fs";
import * as XLSX from "xlsx";

const jobs = [["WO-001776", "CRW-031", 65.84], ["WO-000727", "CRW-040", 81.41], ["WO-003904", "CRW-022", 94.03], ["WO-004723", "CRW-007", 44.14], ["WO-001720", "CRW-028", 12.27]];
let seed = 42; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const timesheets = [];
let n = 1;
for (const [wo, crew, total] of jobs) {
  let left = total; let day = 0;
  while (left > 0.5) {
    const hours = Math.min(left, Math.round((6 + rand() * 4) * 4) / 4);
    const overtime = hours > 8.5 ? Math.round((hours - 8) * 4) / 4 : 0;
    const d = new Date(Date.UTC(2024, 0, 3 + day)); day += 1 + Math.floor(rand() * 2);
    timesheets.push({ timesheet_id: `TS-${String(n++).padStart(5, "0")}`, work_order_id: wo, crew_id: crew, work_date: d.toISOString().slice(0, 10), hours_booked: hours, overtime_hours: overtime, approved_by: rand() > 0.2 ? "Superintendent (synthetic)" : "" });
    left -= hours;
  }
}
const roster = [["CRW-031", "Field Crew 31"], ["CRW-040", "Field Crew 40"], ["CRW-022", "Field Crew 22"], ["CRW-007", "Field Crew 07"], ["CRW-028", "Field Crew 28"]]
  .map(([crew_id, crew_name]) => ({ crew_id, crew_name, journeyman_carpenters: 2 + Math.floor(rand() * 4), apprentices: Math.floor(rand() * 3), shift: rand() > 0.5 ? "day" : "early" }));
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(timesheets), "timesheets");
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(roster), "crew_roster");
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["About this file"], ["Synthetic construction crew timesheets for the AtlasOps Business Brain demo. Crew and work-order IDs match the demo data; all values are invented."]]), "readme");
writeFileSync("public/samples/crew_timesheets.xlsx", XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
console.log(`timesheets: ${timesheets.length} rows, roster: ${roster.length} rows`);
