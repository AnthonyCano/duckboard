import { notFound } from "next/navigation";
import { bumpKpi, deleteItem, deleteKpi, saveKpi, setItemDone } from "@/app/actions";
import { all, first, getUser, type Person } from "@/lib/db";
import { execKpis, type ExecKpi } from "@/lib/kpi";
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

// Term total against target. Single series: no legend, the numbers sit beside it.
function Meter({ k }: { k: ExecKpi }) {
  const pct = Math.min(100, Math.round((k.total / k.target) * 100));
  const met = k.total >= k.target;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{k.name}</span>
        <span className="flex shrink-0 items-center gap-1 text-[13px] text-ink-2 tabular-nums">
          {met && <Check size={14} className="text-ok" />}
          <span><span className="font-semibold text-ink">{k.total}</span> of {k.target}</span>
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[#eef0f3]" role="progressbar" aria-label={k.name} aria-valuenow={k.total} aria-valuemin={0} aria-valuemax={k.target}>
        <div className={`h-full rounded-full ${met ? "bg-[#1f7a55]" : "bg-accent"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function EditKpis({ kpis }: { kpis: ExecKpi[] }) {
  return (
    <div id="edit-kpis" popover="auto" className="modal">
      <div className="modal-head">
        <h2 className="text-lg font-bold">Your KPIs</h2>
        <button type="button" popoverTarget="edit-kpis" popoverTargetAction="hide" aria-label="Close" className="btn-icon"><X size={18} /></button>
      </div>
      <div className="modal-body gap-3">
        <div className="mr-11 grid grid-cols-[minmax(0,1fr)_6rem_4.5rem] gap-2 text-[13px] font-medium text-ink-2">
          <span>Name</span><span>Term target</span>
        </div>
        {kpis.map((k) => (
          <div key={k.id} className="flex items-center gap-2">
            <form action={saveKpi.bind(null, k.id)} className="grid flex-1 grid-cols-[minmax(0,1fr)_6rem_4.5rem] gap-2">
              <input name="name" defaultValue={k.name} required maxLength={80} aria-label="Name" />
              <input name="target" type="number" inputMode="numeric" min={1} defaultValue={k.target} required aria-label={`Term target for ${k.name}`} className="tabular-nums" />
              <button className="btn-secondary px-0">Save</button>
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
        <form action={saveKpi.bind(null, null)} className="mr-11 grid grid-cols-[minmax(0,1fr)_6rem_4.5rem] gap-2">
          <input name="name" required maxLength={80} aria-label="New KPI name" />
          <input name="target" type="number" inputMode="numeric" min={1} required aria-label="New KPI term target" className="tabular-nums" />
          <button className="btn-primary px-0">Add</button>
        </form>
      </div>
    </div>
  );
}

// An exec's running list: what they did each week, what's still to do, and their own KPIs.
// Other execs in the space can open it read-only at /week/<id>.
export default async function Week({ params }: PageProps<"/week/[[...person]]">) {
  const user = await getUser();
  if (!user.is_exec) notFound();
  const raw = (await params).person;
  const personId = raw ? Number(raw[0]) : user.id;
  const mine = personId === user.id;
  const person = mine ? user : await first<Person>(
    "SELECT u.id, u.email, u.name FROM users u JOIN space_members s ON s.user_id = u.id WHERE u.id = ? AND s.space_id = ? AND s.role = 'exec'",
    personId,
    user.space,
  );
  if (!person) notFound();

  const week = weekOf();
  const term = termOf();
  const from = termStart(term);
  const [items, kpis] = await Promise.all([
    all<Item>(
      `SELECT id, body, week FROM exec_items
       WHERE space_id = ? AND user_id = ? AND (week IS NULL OR week >= ?)
       ORDER BY week DESC, created_at, id`,
      user.space,
      personId,
      from,
    ),
    execKpis(user.space, week, from, personId),
  ]);
  const todo = items.filter((i) => i.week === null);
  const earlier = Object.entries(Object.groupBy(items.filter((i) => i.week && i.week < week), (i) => i.week!));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-7 md:px-12">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {!mine && <Avatar person={person} size={36} />}
        <h1 className="text-2xl leading-10 font-bold text-balance">{mine ? "My week" : `${person.name}’s week`}</h1>
        <span className="text-muted">Week of {shortDate(week)}</span>
      </header>

      <div className="grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex flex-col gap-8">
          {mine && <DumpBox />}
          <List title="Done this week" items={items.filter((i) => i.week === week)} mine={mine} empty="Nothing logged yet" />
          <List title="To-do" items={todo} mine={mine} empty="Nothing on the list" />
        </div>

        <aside className="card flex flex-col md:sticky md:top-7 md:col-start-2 md:row-span-2 md:row-start-1">
          <h2 className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-1 text-[15px] font-semibold">
            KPIs<span className="text-[13px] font-normal text-muted">{termLabel(term)}</span>
          </h2>
          {kpis.length === 0 && <p className="px-4 py-3 text-muted">No KPIs yet</p>}
          {kpis.map((k) => (
            <div key={k.id} className="flex flex-col gap-2.5 border-b border-line px-4 py-3.5">
              <Meter k={k} />
              {mine ? (
                <div className="flex items-center justify-between text-[13px] text-muted">
                  This week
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
              ) : (
                <div className="flex justify-between text-[13px] text-muted">This week<span className="font-semibold text-ink tabular-nums">{k.this_week}</span></div>
              )}
            </div>
          ))}
          {mine && (
            <>
              <button type="button" popoverTarget="edit-kpis" className="btn-ghost m-2 self-start">Edit KPIs</button>
              <EditKpis kpis={kpis} />
            </>
          )}
        </aside>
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
