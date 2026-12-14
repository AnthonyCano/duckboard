import { termLabel } from "./dates";
import { pct } from "@/lib/kpi";

export type Row = { id: number; name: string; term: number | null; cards: number; done: number; timed: number; on_time: number };

// What happened to each of the person's cards on a project, as one bar split into parts.
// Colors validated with the dataviz checker; counts print inside parts wide enough for them,
// and every part answers hover and focus. The table below carries every number too.
const PARTS = [
  { key: "on_time", label: "On time", fill: "#2554d9", ink: "#ffffff" },
  { key: "late", label: "Late", fill: "#e8590c", ink: "#ffffff" },
  { key: "undated", label: "Done, no due date", fill: "#8ba2e6", ink: "#0b0b0b" },
  { key: "open", label: "Not done", fill: "#eef0f3", ink: "#5b6576" },
] as const;

function split(r: Row) {
  return { on_time: r.on_time, late: r.timed - r.on_time, undated: r.done - r.timed, open: r.cards - r.done };
}

export function CardOutcomes({ rows }: { rows: Row[] }) {
  return (
    <figure className="flex flex-col gap-4">
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-ink-2" aria-label="Legend">
        {PARTS.map((p) => (
          <li key={p.key} className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-[3px] ring-1 ring-black/10 ring-inset" style={{ background: p.fill }} aria-hidden />{p.label}
          </li>
        ))}
      </ul>
      <ol className="flex flex-col gap-3.5">
        {rows.map((r) => {
          const parts = split(r);
          const rate = r.timed ? r.on_time / r.timed : null;
          return (
            <li key={r.id} className="grid grid-cols-1 items-center gap-x-4 gap-y-1.5 sm:grid-cols-[minmax(9rem,13rem)_1fr_6.5rem]">
              <div className="min-w-0">
                <div className="truncate font-medium">{r.name}</div>
                <div className="text-xs text-muted">{r.term ? termLabel(r.term) : ""} · {r.cards} {r.cards === 1 ? "card" : "cards"}</div>
              </div>
              <div className="flex h-7 gap-0.5" role="img" aria-label={`${r.name}: ${PARTS.map((p) => `${parts[p.key]} ${p.label.toLowerCase()}`).join(", ")}`}>
                {r.cards === 0 ? (
                  <span className="flex flex-1 items-center rounded bg-[#eef0f3] px-2.5 text-xs text-muted">No cards assigned</span>
                ) : (
                  PARTS.filter((p) => parts[p.key] > 0).map((p) => {
                    const n = parts[p.key];
                    return (
                      <span
                        key={p.key}
                        tabIndex={0}
                        className="group relative flex items-center rounded px-2 outline-none transition-[filter] duration-150 hover:brightness-105 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                        style={{ flexGrow: n, flexBasis: 0, background: p.fill, color: p.ink }}
                      >
                        {/* Parts under 8% of the bar are too narrow for their count: it stays in the tooltip and table. */}
                        <span className={`text-xs font-semibold tabular-nums ${n / r.cards < 0.08 ? "sr-only" : ""}`}>{n}</span>
                        <span
                          role="tooltip"
                          className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 w-max -translate-x-1/2 rounded-lg bg-ink px-3 py-2 text-xs text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                        >
                          <span className="block text-sm font-semibold tabular-nums">{n} of {r.cards}</span>
                          <span className="block text-white/80">{p.label} · {r.name}</span>
                        </span>
                      </span>
                    );
                  })
                )}
              </div>
              <div className="text-[13px] sm:text-right">
                {rate === null ? <span className="text-muted">–</span> : <><span className="font-semibold tabular-nums">{pct(rate)}</span> <span className="text-muted">on time</span></>}
              </div>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
