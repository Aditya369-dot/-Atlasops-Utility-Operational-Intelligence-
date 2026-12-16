import Link from "next/link";
import { Icon } from "./app-shell";

/** Shown wherever the AI investigation would run when the public demo has no model key. */
export function AIDisabled({ compact = false }: { compact?: boolean }) {
  return <div className="relative overflow-hidden rounded-xl border border-line bg-[linear-gradient(135deg,rgba(91,214,234,0.06),rgba(154,134,255,0.06))] p-5">
    <div className="flex items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-cyan/30 bg-cyan/10 text-cyan"><Icon name="lock" /></span>
      <div>
        <p className="font-semibold text-fg">AI investigation is off in this public demo</p>
        <p className="mt-1 text-sm leading-6 text-muted">In a full deployment, this reads the work order, its cost records and related site notes and procedures, then writes a short summary of likely causes with a citation for every claim. It never acts on its own.</p>
      </div>
    </div>
    {!compact && <ol className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
      {["Retrieves the record and related documents", "Writes likely causes, each with a source", "Suggests actions for a person to approve"].map((t, i) => <li key={t} className="flex gap-2 rounded-lg border border-line/70 bg-ink/40 px-3 py-2 text-muted"><span className="font-semibold text-cyan">{i + 1}</span>{t}</li>)}
    </ol>}
    <p className="mt-4 text-sm text-muted">The risk score, cost history and approvals on this page are live. <Link href="/evals" className="font-medium text-violet hover:underline">See how the AI was tested</Link></p>
  </div>;
}
