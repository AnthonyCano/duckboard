import { deleteItem, setItemDone } from "@/app/actions";
import { type ExecKpi, kpiValue } from "@/lib/kpi";
import { Check, X } from "../../icons";

// Pieces of the weekly log shared with the Profile page.

export type Item = { id: number; body: string; week: string | null; kpi_name?: string | null; kpi_kind?: ExecKpi["kind"] | null; kpi_amount?: number | null };

// The KPI an item counted toward, quietly after its text: "Funding secured +$500" or "Posts published 12".
export function ItemKpi({ item }: { item: Item }) {
  if (!item.kpi_name || item.kpi_amount === null || item.kpi_amount === undefined || !item.kpi_kind) return null;
  const adds = item.kpi_kind === "count" || item.kpi_kind === "dollars";
  return <span className="block text-[13px] text-muted tabular-nums">{item.kpi_name} {adds ? "+" : "· "}{kpiValue(item.kpi_kind, item.kpi_amount)}</span>;
}

export function ItemRow({ item, mine }: { item: Item; mine: boolean }) {
  const done = item.week !== null;
  const box = `grid h-5 w-5 shrink-0 place-items-center rounded-md border ${done ? "border-ok bg-ok text-white" : "border-line-strong bg-surface"}`;
  return (
    <li className="group flex items-start gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
      {mine ? (
        <form action={setItemDone.bind(null, item.id, !done)} className="-m-1.5 flex">
          <button aria-label={done ? `Move back to to-do: ${item.body}` : `Mark done: ${item.body}`} className="p-1.5 [&>span]:transition-colors hover:[&>span]:border-accent">
            <span className={box}>{done && <Check size={14} />}</span>
          </button>
        </form>
      ) : (
        <span className={`mt-px ${done ? box : "mx-1.5 mt-[calc(0.5lh-4px)] h-2 w-2 shrink-0 rounded-full bg-line-strong"}`} aria-hidden>{done && <Check size={14} />}</span>
      )}
      <span className="min-w-0 flex-1 break-words">{item.body}<ItemKpi item={item} /></span>
      {mine && (
        <form action={deleteItem.bind(null, item.id)} className="-my-1.5 flex">
          <button aria-label={`Delete: ${item.body}`} className="btn-icon h-8 w-8 hover:text-danger pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 focus-visible:opacity-100"><X size={14} /></button>
        </form>
      )}
    </li>
  );
}

// Where the KPI stands against its term target. Single series: no legend, the numbers sit beside it.
export function Meter({ k }: { k: ExecKpi }) {
  const total = k.total ?? 0;
  const pct = Math.min(100, Math.round((total / k.target) * 100));
  const met = total >= k.target;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{k.name}</span>
        <span className="flex shrink-0 items-center gap-1 text-[13px] text-ink-2 tabular-nums">
          {met && <Check size={14} className="text-ok" />}
          {k.total === null ? <span className="text-muted">Not set</span> : <span><span className="font-semibold text-ink">{kpiValue(k.kind, k.total)}</span> of {kpiValue(k.kind, k.target)}</span>}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[#eef0f3]" role="progressbar" aria-label={k.name} aria-valuenow={total} aria-valuemin={0} aria-valuemax={k.target}>
        <div className={`h-full rounded-full ${met ? "bg-[#1f7a55]" : "bg-accent"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

