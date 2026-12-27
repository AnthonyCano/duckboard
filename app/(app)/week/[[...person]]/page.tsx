import { getCloudflareContext } from "@opennextjs/cloudflare";
import { notFound } from "next/navigation";
import { addPull, addPulls, addSeatKpis, bumpKpi, deleteItem, deleteKpi, saveKpi, setItemDone, setKpi } from "@/app/actions";
import { all, first, getUser, type Person } from "@/lib/db";
import { weekPulls, type WeekPull } from "@/lib/github";
import { execKpis, type ExecKpi, kpiValue } from "@/lib/kpi";
import { addsUp, KINDS, SEATS } from "@/lib/seats";
import { Check, Minus, Plus, X } from "../../../icons";
import { Avatar } from "../../avatar";
import { shortDate, termLabel, termOf, termStart, weekOf } from "../../dates";
import { DumpBox } from "../dump-box";

type Item = { id: number; body: string; week: string | null };

function ItemRow({ item, mine }: { item: Item; mine: boolean }) {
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
      <span className="min-w-0 flex-1 break-words">{item.body}</span>
      {mine && (
        <form action={deleteItem.bind(null, item.id)} className="-my-1.5 flex">
          <button aria-label={`Delete: ${item.body}`} className="btn-icon h-8 w-8 hover:text-danger pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 focus-visible:opacity-100"><X size={14} /></button>
        </form>
      )}
    </li>
  );
}

function List({ title, items, mine, empty }: { title: string; items: Item[]; mine: boolean; empty: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-baseline gap-2 text-[15px] font-semibold">{title}<span className="text-[13px] font-normal text-muted tabular-nums">{items.length}</span></h2>
      {items.length ? <ul className="card">{items.map((i) => <ItemRow key={i.id} item={i} mine={mine} />)}</ul> : <p className="text-muted">{empty}</p>}
    </section>
  );
}

// PRs merged this week that aren't on the list yet, one click from "Done this week".
function Pulls({ pulls }: { pulls: WeekPull[] }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="flex items-baseline gap-2 text-[15px] font-semibold">Merged this week<span className="text-[13px] font-normal text-muted tabular-nums">{pulls.length}</span></h2>
        {pulls.length > 1 && <form action={addPulls}><button className="btn-secondary btn-sm">Add all</button></form>}
      </div>
      <ul className="card">
        {pulls.map((p) => (
          <li key={`${p.repo}#${p.number}`} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="break-words">{p.title}</span>
              <a href={p.url} target="_blank" rel="noreferrer" className="self-start text-[13px] text-muted tabular-nums hover:text-accent hover:underline">{p.repo}#{p.number}</a>
            </span>
            <form action={addPull.bind(null, p.repo, p.number)}>
              <button aria-label={`Add: ${p.title}`} className="btn-secondary btn-sm">Add</button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Where the KPI stands against its term target. Single series: no legend, the numbers sit beside it.
function Meter({ k }: { k: ExecKpi }) {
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

// Counts step by one. Dollars and readings are typed: this week's dollars, or where it stands now.
function KpiInput({ k, mine }: { k: ExecKpi; mine: boolean }) {
  const label = addsUp(k.kind) ? "This week" : "Now";
  const value = addsUp(k.kind) ? k.this_week : k.total;
  if (!mine) {
    // A reading's value is already on the meter.
    return addsUp(k.kind) && <div className="flex justify-between text-[13px] text-muted">{label}<span className="font-semibold text-ink tabular-nums">{value === null ? "Not set" : kpiValue(k.kind, value)}</span></div>;
  }
  if (k.kind === "count") {
    return (
      <div className="flex items-center justify-between text-[13px] text-muted">
        {label}
        <span className="flex items-center">
          <form action={bumpKpi.bind(null, k.id, -1)}>
            <button aria-label={`One less: ${k.name}`} disabled={!k.this_week} className="btn-icon h-8 w-8 disabled:opacity-40"><Minus /></button>
          </form>
          <span className="w-7 text-center font-semibold text-ink tabular-nums" aria-live="polite">{k.this_week}</span>
          <form action={bumpKpi.bind(null, k.id, 1)}>
            <button aria-label={`One more: ${k.name}`} className="btn-icon h-8 w-8"><Plus /></button>
          </form>
        </span>
      </div>
    );
  }
  return (
    <form action={setKpi.bind(null, k.id)} className="flex items-center justify-between gap-2 text-[13px] text-muted">
      {label}
      <span className="flex items-center gap-1.5">
        <span className="flex h-8 w-24 items-center rounded-lg border border-line-strong bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25">
          {k.kind === "dollars" && <span className="pl-2.5" aria-hidden>$</span>}
          <input key={value} name="value" type="number" inputMode="numeric" min={0} max={k.kind === "percent" ? 100 : undefined} defaultValue={value ?? ""} required aria-label={`${label}: ${k.name}`} className="h-full w-full min-w-0 border-0 bg-transparent px-2 focus:ring-0 text-right font-semibold text-ink tabular-nums outline-none" />
          {k.kind === "percent" && <span className="pr-2.5" aria-hidden>%</span>}
        </span>
        <button className="btn-secondary h-8 px-3">Save</button>
      </span>
    </form>
  );
}

const kpiGrid = "grid flex-1 grid-cols-[5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[minmax(0,1fr)_5.5rem_10.5rem_4.5rem]";

function KindSelect({ value, label }: { value?: string; label: string }) {
  return (
    <select name="kind" defaultValue={value ?? "count"} aria-label={label}>
      {Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
}

function EditKpis({ kpis }: { kpis: ExecKpi[] }) {
  return (
    <div id="edit-kpis" popover="auto" className="modal w-[min(46rem,calc(100vw-2rem))]">
      <div className="modal-head">
        <h2 className="text-lg font-bold">Your KPIs</h2>
        <button type="button" popoverTarget="edit-kpis" popoverTargetAction="hide" aria-label="Close" className="btn-icon"><X size={18} /></button>
      </div>
      <div className="modal-body gap-3">
        <div className="mr-11 hidden gap-2 text-[13px] font-medium text-ink-2 sm:grid sm:grid-cols-[minmax(0,1fr)_5.5rem_10.5rem_4.5rem]">
          <span>Name</span><span>Term target</span><span>Type</span>
        </div>
        {kpis.map((k) => (
          <div key={k.id} className="flex items-center gap-2">
            <form action={saveKpi.bind(null, k.id)} className={kpiGrid}>
              <input name="name" defaultValue={k.name} required maxLength={80} aria-label="Name" className="col-span-2 sm:col-span-1" />
              <input name="target" type="number" inputMode="numeric" min={1} defaultValue={k.target} required aria-label={`Term target for ${k.name}`} className="tabular-nums" />
              <KindSelect value={k.kind} label={`Type for ${k.name}`} />
              <button className="btn-secondary col-span-2 px-0 sm:col-span-1">Save</button>
            </form>
            <button type="button" popoverTarget={`delete-kpi-${k.id}`} aria-label={`Delete ${k.name}`} className="btn-icon hover:text-danger"><X /></button>
            <div id={`delete-kpi-${k.id}`} popover="auto" className="modal w-[min(26rem,calc(100vw-2rem))]">
              <div className="modal-body">
                <h2 className="text-lg font-bold text-balance">Delete “{k.name}”?</h2>
                <p className="text-ink-2">Every count logged for it goes too.</p>
              </div>
              <div className="modal-foot">
                <button type="button" popoverTarget={`delete-kpi-${k.id}`} popoverTargetAction="hide" className="btn-secondary">Cancel</button>
                <form action={deleteKpi.bind(null, k.id)}><button className="btn-danger">Delete</button></form>
              </div>
            </div>
          </div>
        ))}
        <form action={saveKpi.bind(null, null)} className={`mr-11 ${kpiGrid}`}>
          <input name="name" required maxLength={80} aria-label="New KPI name" className="col-span-2 sm:col-span-1" />
          <input name="target" type="number" inputMode="numeric" min={1} required aria-label="New KPI term target" className="tabular-nums" />
          <KindSelect label="New KPI type" />
          <button className="btn-primary col-span-2 px-0 sm:col-span-1">Add</button>
        </form>
      </div>
    </div>
  );
}

// Everyone's running list: what they did each week and what's still to do. Execs also keep
// their KPIs here. Execs can open anyone's week in their space read-only at /week/<id>.
export default async function Week({ params }: PageProps<"/week/[[...person]]">) {
  const user = await getUser();
  const raw = (await params).person;
  const personId = raw ? Number(raw[0]) : user.id;
  const mine = personId === user.id;
  if (!mine && !user.is_exec) notFound();
  const person = await first<Person & { seat: string | null; role: string }>(
    "SELECT u.id, u.email, u.name, s.seat, s.role FROM users u JOIN space_members s ON s.user_id = u.id WHERE u.id = ? AND s.space_id = ? AND u.name IS NOT NULL",
    personId,
    user.space,
  );
  if (!person) notFound();
  const exec = person.role === "exec";

  const week = weekOf();
  const term = termOf();
  const from = termStart(term);
  const [items, kpis, pulls] = await Promise.all([
    all<Item>(
      `SELECT id, body, week FROM week_items
       WHERE space_id = ? AND user_id = ? AND (week IS NULL OR week >= ?)
       ORDER BY week DESC, created_at, id`,
      user.space,
      personId,
      from,
    ),
    exec ? execKpis(user.space, week, from, personId) : [],
    mine ? weekPulls(user.id, user.space) : [],
  ]);
  const todo = items.filter((i) => i.week === null);
  const seat = exec && person.seat ? SEATS[person.seat] : undefined;
  const missing = seat?.kpis.filter(([n]) => !kpis.some((k) => k.name === n)).length ?? 0;
  const earlier = Object.entries(Object.groupBy(items.filter((i) => i.week && i.week < week), (i) => i.week!));

  return (
    <div className={`mx-auto flex w-full flex-col gap-8 px-4 py-7 md:px-12 ${exec ? "max-w-5xl" : "max-w-3xl"}`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {!mine && <Avatar person={person} size={36} />}
        <h1 className="text-2xl leading-10 font-bold text-balance">{mine ? "Weekly log" : `${person.name}’s weekly log`}</h1>
        <span className="text-muted">{seat && `${person.seat} · `}Week of {shortDate(week)}</span>
      </header>

      <div className={`grid items-start gap-8 ${exec ? "md:grid-cols-[minmax(0,1fr)_18rem]" : ""}`}>
        <div className="flex flex-col gap-8">
          {mine && <DumpBox email={(getCloudflareContext().env.WEEK_EMAIL as string) || undefined} />}
          {pulls.length > 0 && <Pulls pulls={pulls} />}
          <List title="Done this week" items={items.filter((i) => i.week === week)} mine={mine} empty="Nothing logged yet" />
          <List title="To-do" items={todo} mine={mine} empty="Nothing on the list" />
        </div>

        {exec && <aside className="card flex flex-col md:sticky md:top-7 md:col-start-2 md:row-span-2 md:row-start-1">
          <h2 className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-1 text-[15px] font-semibold">
            KPIs<span className="text-[13px] font-normal text-muted">{termLabel(term)}</span>
          </h2>
          {seat && <p className="border-b border-line px-4 pb-3 text-[13px] text-ink-2">{seat.north}</p>}
          {kpis.length === 0 && <p className="px-4 py-3 text-muted">No KPIs yet</p>}
          {kpis.map((k) => (
            <div key={k.id} className="flex flex-col gap-2.5 border-b border-line px-4 py-3.5">
              <Meter k={k} />
              <KpiInput k={k} mine={mine} />
            </div>
          ))}
          {mine && (
            <div className="flex flex-wrap gap-1 p-2">
              <button type="button" popoverTarget="edit-kpis" className="btn-ghost">Edit KPIs</button>
              {missing > 0 && <form action={addSeatKpis}><button className="btn-ghost">Add the {person.seat} KPIs</button></form>}
              <EditKpis kpis={kpis} />
            </div>
          )}
        </aside>}
        {earlier.length > 0 && (
          <section className="flex flex-col gap-3 md:col-start-1">
            <h2 className="text-[15px] font-semibold">Earlier this term</h2>
            <div className="card">
              {earlier.map(([w, list]) => (
                <details key={w} className="group border-b border-line last:border-b-0">
                  <summary className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-bg">
                    <span className="font-medium">Week of {shortDate(w)}</span>
                    <span className="text-[13px] text-muted tabular-nums">{list!.length} done</span>
                  </summary>
                  <ul className="border-t border-line">{list!.map((i) => <ItemRow key={i.id} item={i} mine={false} />)}</ul>
                </details>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
