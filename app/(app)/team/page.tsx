import Link from "next/link";
import { all, getUser } from "@/lib/db";
import { Avatar } from "../avatar";
import { shortDate, sqlToWall, termLabel, weekOf } from "../dates";

const day = (sql: string) => shortDate(sqlToWall(sql));
const daysBetween = (a: string, b: string) => Math.ceil((Date.parse(`${b.replace(" ", "T")}Z`) - Date.parse(`${a.replace(" ", "T")}Z`)) / 86_400_000);

// The team you're on right now, lead or member: who has done what and when, so the record speaks for itself.
// On time = done by the card's first due date (original_due_at), as everywhere else.
export default async function MyTeam() {
  const user = await getUser();
  const projects = await all<{ id: number; name: string; org: string; color: string; term: number | null; lead_id: number | null }>(
    `SELECT id, name, org, color, term, lead_id FROM projects
     WHERE space_id = ?2 AND archived = 0 AND closed_at IS NULL AND published_at IS NOT NULL
       AND id IN (SELECT project_id FROM project_members WHERE user_id = ?1)
     ORDER BY lead_id = ?1 DESC, term DESC, name`,
    user.id,
    user.space,
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-7 md:px-12">
      <h1 className="text-2xl leading-10 font-bold text-balance">Team progress</h1>
      {projects.length === 0 && <p className="text-muted">You’re not on a team right now</p>}
      {projects.map((p) => <Team key={p.id} project={p} />)}
    </div>
  );
}

async function Team({ project }: { project: { id: number; name: string; org: string; color: string; term: number | null; lead_id: number | null } }) {
  const [people, open, done] = await Promise.all([
    all<{ id: number; name: string | null; email: string; done: number; on_time: number; late: number; overdue: number; open: number; last_done: string | null }>(
      `SELECT u.id, u.name, u.email,
         COUNT(CASE WHEN t.status = 'done' THEN 1 END) AS done,
         COUNT(CASE WHEN t.status = 'done' AND t.done_at <= t.original_due_at THEN 1 END) AS on_time,
         COUNT(CASE WHEN t.status = 'done' AND t.done_at > t.original_due_at THEN 1 END) AS late,
         COUNT(CASE WHEN t.status != 'done' AND t.due_at < datetime('now') THEN 1 END) AS overdue,
         COUNT(CASE WHEN t.status != 'done' THEN 1 END) AS open,
         MAX(t.done_at) AS last_done
       FROM project_members m JOIN users u ON u.id = m.user_id
       LEFT JOIN tasks t ON t.project_id = m.project_id AND t.assignee_id = u.id
       WHERE m.project_id = ?1
       GROUP BY u.id ORDER BY u.id = ?2 DESC, u.name COLLATE NOCASE`,
      project.id,
      project.lead_id,
    ),
    all<{ id: number; title: string; due_at: string; who: string | null }>(
      `SELECT t.id, t.title, t.due_at, COALESCE(u.name, u.email) AS who FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.project_id = ? AND t.status != 'done' AND t.due_at < datetime('now') ORDER BY t.due_at`,
      project.id,
    ),
    all<{ id: number; title: string; done_at: string; original_due_at: string | null; uid: number | null; name: string | null; email: string | null }>(
      `SELECT t.id, t.title, t.done_at, t.original_due_at, u.id AS uid, u.name, u.email FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.project_id = ? AND t.status = 'done' AND t.done_at IS NOT NULL ORDER BY t.done_at DESC`,
      project.id,
    ),
  ]);
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  const card = (id: number) => `/projects/${project.id}?card=${id}`;
  // Finished cards by the week they were done in (Pacific), newest week first.
  const weeks = Object.entries(Object.groupBy(done, (t) => weekOf(new Date(`${t.done_at.replace(" ", "T")}Z`))) as Record<string, typeof done>);

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center gap-3">
        <span className="h-3.5 w-3.5 rounded" style={{ background: project.color }} aria-hidden />
        <Link href={`/projects/${project.id}`} className="text-lg font-semibold hover:text-accent hover:underline">{project.name}</Link>
        <span className="text-muted">{[project.org, project.term && termLabel(project.term)].filter(Boolean).join(" · ")}</span>
      </header>

      <div className="card overflow-x-auto">
        <table className="whitespace-nowrap">
          <thead><tr><th>Person</th><th>Done</th><th>On time</th><th>Late</th><th>Overdue now</th><th>Open</th><th>Last done</th></tr></thead>
          <tbody>
            {people.map((m) => (
              <tr key={m.id}>
                <td>
                  <span className="flex items-center gap-2.5">
                    <Avatar person={m} size={28} />
                    <span className="font-medium">{m.name ?? m.email}</span>
                    {m.id === project.lead_id && <span className="text-xs text-muted">Lead</span>}
                  </span>
                </td>
                <td className="tabular-nums">{m.done}</td>
                <td className="tabular-nums">{m.on_time}</td>
                <td className={`tabular-nums ${m.late ? "font-semibold text-danger" : ""}`}>{m.late}</td>
                <td className={`tabular-nums ${m.overdue ? "font-semibold text-danger" : ""}`}>{m.overdue}</td>
                <td className="tabular-nums">{m.open}</td>
                <td className="tabular-nums text-ink-2">{m.last_done ? day(m.last_done) : "Nothing yet"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h2 className="text-[15px] font-semibold">Overdue <span className="font-normal text-muted tabular-nums">{open.length}</span></h2>
          <ul className="card">
            {open.map((t) => (
              <li key={t.id} className="border-b border-line last:border-0">
                <Link href={card(t.id)} className="flex flex-col gap-0.5 px-4 py-3 hover:bg-bg sm:flex-row sm:items-center sm:gap-3">
                  <span className="min-w-0 font-medium sm:flex-1">{t.title}</span>
                  <span className="shrink-0 text-ink-2">{t.who ?? "Unassigned"}</span>
                  <span className="font-semibold text-danger tabular-nums">Due {day(t.due_at)} · {daysBetween(t.due_at, now)} {daysBetween(t.due_at, now) === 1 ? "day" : "days"} late</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        <h2 className="text-[15px] font-semibold">Done so far <span className="font-normal text-muted tabular-nums">{done.length}</span></h2>
        {done.length === 0 ? <p className="text-muted">Nothing done yet</p> : <div className="flex flex-col gap-2">{weeks.map(([week, cards], i) => {
          const late = cards.filter((t) => t.original_due_at && t.done_at > t.original_due_at).length;
          return (
          // Newest week open; older ones fold away so the page stays short.
          <details key={week} open={i === 0} className="group card">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-[inherit] px-4 py-3 hover:bg-bg [&::-webkit-details-marker]:hidden">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-muted transition-transform duration-150 group-open:rotate-90" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
              <span className="flex-1 font-medium">Week of {shortDate(week)}</span>
              {late > 0 && <span className="text-[13px] font-semibold text-danger tabular-nums">{late} late</span>}
              <span className="text-[13px] text-muted tabular-nums">{cards.length} done</span>
            </summary>
            <ul className="border-t border-line">
              {cards.map((t) => {
                const late = t.original_due_at && t.done_at > t.original_due_at ? daysBetween(t.original_due_at, t.done_at) : 0;
                return (
                  <li key={t.id} className="border-b border-line last:border-0">
                    <Link href={card(t.id)} className="grid grid-cols-[3rem_1fr] items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-bg sm:flex">
                      <span className="shrink-0 text-[13px] text-muted tabular-nums sm:w-12">{day(t.done_at)}</span>
                      <span className="min-w-0 font-medium sm:flex-1 sm:truncate">{t.title}</span>
                      <span className="col-start-2 flex items-center gap-3 sm:contents">
                      {late > 0 && <span className="shrink-0 text-[13px] font-semibold text-danger tabular-nums">{late} {late === 1 ? "day" : "days"} late</span>}
                      <span className="flex w-36 shrink-0 items-center gap-2 text-ink-2">
                        {t.uid ? <><Avatar person={{ name: t.name, email: t.email ?? "" }} size={22} /><span className="truncate">{t.name ?? t.email}</span></> : <span className="text-muted">Unassigned</span>}
                      </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </details>
          );
        })}</div>}
      </div>
    </section>
  );
}
