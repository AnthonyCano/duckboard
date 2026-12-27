import Link from "next/link";
import { notFound } from "next/navigation";
import { unlinkGithub } from "@/app/actions";
import { all, first, getUser, spaceName } from "@/lib/db";
import { githubOn, githubStats } from "@/lib/github";
import { canSeePerson, execKpis, ledProjects, pct, personProjects, rate, sum, type CardStats } from "@/lib/kpi";
import { SEATS } from "@/lib/seats";
import { CRITERIA, reviewsAbout, type Review } from "@/lib/reviews";
import { Avatar } from "../../avatar";
import { prevTerm, shortDate, termLabel, termOf, termStart, weekOf } from "../../dates";
import { type Item, ItemRow, Meter } from "../../week/log-parts";
import { CardOutcomes } from "../../on-time-chart";

// This term against last term, signed, naming both. Green when it's good news.
function Delta({ value, unit, upIsGood = true }: { value: number | null; unit: string; upIsGood?: boolean }) {
  if (value === null) return null;
  const good = value === 0 ? null : (value > 0) === upIsGood;
  const last = termLabel(prevTerm(termOf()));
  return (
    <span className="text-muted">
      {termLabel(termOf())} ·{" "}
      {value === 0 ? `same as ${last}` : (
        <><span className={good ? "text-ok" : "text-danger"}>{value > 0 ? "+" : "−"}{Math.abs(value)}{unit}</span> vs {last}</>
      )}
    </span>
  );
}

function Tile({ label, value, children }: { label: string; value: string | number; children?: React.ReactNode }) {
  return (
    <div className="card flex flex-col gap-1 p-5">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="text-[32px] leading-10 font-semibold tabular-nums">{value}</dd>
      <dd className="text-[13px] empty:hidden">{children}</dd>
    </div>
  );
}

// Average per area, then each note with who wrote it and where.
function ReviewBlock({ title, reviews }: { title: string; reviews: Review[] }) {
  const avg = (k: (typeof CRITERIA)[number][0]) => reviews.reduce((n, r) => n + r[k], 0) / reviews.length;
  const notes = reviews.filter((r) => r.note);
  return (
    <section className="flex flex-col gap-3.5">
      <h2 className="text-[15px] font-semibold">{title} <span className="font-normal text-muted">· {reviews.length} {reviews.length === 1 ? "review" : "reviews"}</span></h2>
      <div className="card grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4">
        {CRITERIA.map(([k, label]) => (
          <div key={k} className="flex flex-col gap-1 bg-surface p-4">
            <span className="text-[13px] text-muted">{label}</span>
            <span className="text-2xl font-semibold tabular-nums">{avg(k).toFixed(1)}<span className="text-sm font-normal text-muted"> / 5</span></span>
          </div>
        ))}
      </div>
      {notes.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {notes.map((r, i) => (
            <li key={i} className="card flex flex-col gap-1.5 p-4">
              <p className="break-words whitespace-pre-wrap">{r.note}</p>
              <p className="text-[13px] text-muted">{r.reviewer ?? "Former member"} · {r.project}{r.term ? `, ${termLabel(r.term)}` : ""}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const days = (d: number | null) => (d === null ? "–" : `${d.toFixed(1)} d`);

export default async function Person({ params }: PageProps<"/people/[id]">) {
  const id = Number((await params).id);
  const viewer = await getUser();
  if (!(await canSeePerson(viewer, id))) notFound();
  const person = await first<{ id: number; name: string; email: string; role: string; seat: string | null }>(
    `SELECT u.id, u.name, u.email, s.role, s.seat FROM users u JOIN space_members s ON s.user_id = u.id AND s.space_id = ?
     WHERE u.id = ?`,
    viewer.space,
    id,
  );
  if (!person) notFound();

  const [projects, reviews, gh] = await Promise.all([
    personProjects(id, viewer.space),
    reviewsAbout(viewer, id),
    first<{ login: string }>("SELECT login FROM github_accounts WHERE user_id = ?", id),
  ]);
  const ghStats = gh ? await githubStats(gh.login, projects.map((p) => p.id)) : null;
  const self = viewer.id === id;
  // The weekly log and KPIs follow the Weekly log page's rule: yourself, or an exec reading anyone's.
  const seesLog = self || !!viewer.is_exec;
  const from = termStart(termOf());
  const [logItems, kpis] = seesLog
    ? await Promise.all([
        all<Item>(
          `SELECT i.id, i.body, i.week, k.name AS kpi_name, k.kind AS kpi_kind, i.kpi_amount
           FROM week_items i LEFT JOIN exec_kpis k ON k.id = i.kpi_id
           WHERE i.space_id = ? AND i.user_id = ? AND (i.week IS NULL OR i.week >= ?)
           ORDER BY i.week DESC, i.created_at, i.id`,
          viewer.space,
          id,
          from,
        ),
        person.role === "exec" ? execKpis(viewer.space, weekOf(), from, id) : Promise.resolve([]),
      ])
    : [[], []];
  const logWeeks = Object.entries(Object.groupBy(logItems.filter((i) => i.week), (i) => i.week!)) as [string, Item[]][];
  const todoCount = logItems.filter((i) => i.week === null).length;
  const asLead = reviews.filter((r) => r.as_lead);
  const asMember = reviews.filter((r) => !r.as_lead);
  const led = projects.filter((p) => p.role === "lead");
  const team = new Map((await ledProjects(led.map((p) => p.id))).map((r) => [r.id, r]));

  const now = termOf();
  const inTerm = (t: number) => sum(projects.filter((p) => p.term === t));
  const [thisTerm, lastTerm] = [inTerm(now), inTerm(prevTerm(now))];
  // The tiles show this term, matching their "vs last term" line; all terms if nothing this term.
  const current = thisTerm.cards > 0;
  const shown = current ? thisTerm : sum(projects);
  const [rNow, rLast] = [rate(thisTerm), rate(lastTerm)];

  const projectCell = (p: (typeof projects)[number]) => (
    <td>
      <span className="flex items-center gap-2.5">
        <span className="h-3 w-3 shrink-0 rounded" style={{ background: p.color }} aria-hidden />
        <Link href={`/projects/${p.id}`} className="font-medium hover:text-accent hover:underline">{p.name}</Link>
        {p.closed_at && <span className="text-xs text-muted">Closed</span>}
      </span>
    </td>
  );
  const own = (s: CardStats) => (
    <>
      <td className="tabular-nums">{s.done} of {s.cards}</td>
      <td className="tabular-nums">{pct(rate(s))}</td>
      <td className="tabular-nums">{days(s.days_late)}</td>
      <td className={`tabular-nums ${s.overdue ? "font-semibold text-danger" : ""}`}>{s.overdue}</td>
    </>
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-7 md:px-12">
      <header className="flex items-center gap-4">
        <Avatar person={person} size={56} />
        <div className="min-w-0">
          <h1 className="truncate text-2xl leading-10 font-bold">{person.name}</h1>
          <p className="text-muted">
            {spaceName(viewer.space)} · <span className="capitalize">{person.role}</span>
            {led.length > 0 && ` · Led ${led.length} ${led.length === 1 ? "project" : "projects"}`}
          </p>
        </div>
        {viewer.is_exec && !self && <Link href={`/week/${id}`} className="btn-secondary ml-auto shrink-0">Open week</Link>}
      </header>

      <dl className="grid gap-4 sm:grid-cols-3">
        <Tile label="On-time rate" value={pct(rate(shown))}>
          {current ? <Delta value={rNow !== null && rLast !== null ? Math.round((rNow - rLast) * 100) : null} unit=" pts" /> : projects.length > 0 && <span className="text-muted">All terms</span>}
        </Tile>
        <Tile label="Cards done" value={shown.done}>
          {current ? <Delta value={thisTerm.done - lastTerm.done} unit="" /> : projects.length > 0 && <span className="text-muted">All terms</span>}
        </Tile>
        <Tile label="Projects led" value={led.length}>
          <span className="text-muted">of {projects.length} {projects.length === 1 ? "project" : "projects"}</span>
        </Tile>
      </dl>

      {seesLog && (logWeeks.length > 0 || todoCount > 0 || kpis.length > 0) && (
        <div className={`grid items-start gap-8 ${kpis.length ? "md:grid-cols-[minmax(0,1fr)_20rem]" : ""}`}>
          <section className="flex flex-col gap-3">
            <h2 className="flex items-baseline gap-2 text-[15px] font-semibold">
              Weekly log<span className="text-[13px] font-normal text-muted">{termLabel(termOf())}{todoCount > 0 && ` · ${todoCount} to-do`}</span>
            </h2>
            {logWeeks.length ? (
              <div className="card">
                {logWeeks.map(([w, list], i) => (
                  <details key={w} open={i === 0} className="group border-b border-line last:border-b-0">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-bg [&::-webkit-details-marker]:hidden">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-muted transition-transform duration-150 group-open:rotate-90" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
                      <span className="flex-1 font-medium">Week of {shortDate(w)}</span>
                      <span className="text-[13px] text-muted tabular-nums">{list.length} done</span>
                    </summary>
                    <ul className="border-t border-line">{list.map((it) => <ItemRow key={it.id} item={it} mine={false} />)}</ul>
                  </details>
                ))}
              </div>
            ) : (
              <p className="text-muted">Nothing logged this term</p>
            )}
          </section>
          {kpis.length > 0 && (
            <section className="card flex flex-col">
              <h2 className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-1 text-[15px] font-semibold">
                KPIs<span className="text-[13px] font-normal text-muted">{person.seat ?? termLabel(termOf())}</span>
              </h2>
              {person.seat && SEATS[person.seat] && <p className="border-b border-line px-4 pb-3 text-[13px] text-ink-2">{SEATS[person.seat].north}</p>}
              {kpis.map((k) => <div key={k.id} className="border-b border-line px-4 py-3.5 last:border-b-0"><Meter k={k} /></div>)}
            </section>
          )}
        </div>
      )}

      <section className="card flex flex-col gap-5 p-5">
        <h2 className="text-[15px] font-semibold">Cards by project</h2>
        {projects.length ? (
          <CardOutcomes rows={[...projects].reverse()} />
        ) : (
          <p className="py-10 text-center text-muted">No projects yet</p>
        )}
      </section>

      {led.length > 0 && (
        <section className="flex flex-col gap-3.5">
          <h2 className="text-[15px] font-semibold">As lead</h2>
          <div className="card overflow-x-auto">
            <table className="whitespace-nowrap">
              <thead>
                <tr><th>Project</th><th>Term</th><th>Team cards done</th><th>Team on time</th><th>Sprint completion</th><th>Largest share</th></tr>
              </thead>
              <tbody>
                {[...led].reverse().map((p) => {
                  const t = team.get(p.id);
                  return (
                    <tr key={p.id}>
                      {projectCell(p)}
                      <td className="whitespace-nowrap">{p.term ? termLabel(p.term) : "–"}</td>
                      <td className="tabular-nums">{t ? `${t.done} of ${t.cards}` : "–"}</td>
                      <td className="tabular-nums">{t ? pct(rate(t)) : "–"}</td>
                      <td className="tabular-nums">{t?.sprint_cards ? pct(t.sprint_done / t.sprint_cards) : "–"}</td>
                      <td className="tabular-nums">{pct(t?.top_share ?? null)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3.5">
        <h2 className="text-[15px] font-semibold">{led.length ? "Own cards" : "Projects"}</h2>
        {projects.length ? (
          <div className="card overflow-x-auto">
            <table className="whitespace-nowrap">
              <thead>
                <tr><th>Project</th><th>Term</th><th>Role</th><th>Cards done</th><th>On time</th><th>Avg late</th><th>Overdue</th><th>Slipped sprints</th></tr>
              </thead>
              <tbody>
                {[...projects].reverse().map((p) => (
                  <tr key={p.id}>
                    {projectCell(p)}
                    <td className="whitespace-nowrap">{p.term ? termLabel(p.term) : "–"}</td>
                    <td className="capitalize">{p.role}</td>
                    {own(p)}
                    <td className="tabular-nums">{p.slipped}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-muted">Not on any projects in {spaceName(viewer.space)} yet</p>
        )}
      </section>

      {githubOn() && (gh || self) && (
        <section className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold">
              GitHub{gh && <> <span className="font-normal text-muted">· <a href={`https://github.com/${gh.login}`} target="_blank" rel="noreferrer" className="hover:text-accent hover:underline">{gh.login}</a></span></>}
            </h2>
            {self && gh && (
              <form action={unlinkGithub} className="ml-auto"><button className="btn-ghost btn-sm">Disconnect</button></form>
            )}
          </div>
          {ghStats ? (
            <dl className="card grid grid-cols-2 divide-line sm:grid-cols-5 sm:divide-x">
              {([["PRs opened", ghStats.prs], ["PRs merged", ghStats.merged], ["Reviews given", ghStats.reviews], ["Commits", ghStats.commits], ["Active days", ghStats.active_days]] as const).map(([label, n]) => (
                <div key={label} className="flex flex-col gap-1 p-4">
                  <dt className="text-[13px] text-muted">{label}</dt>
                  <dd className="text-2xl font-semibold tabular-nums">{n}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <a href="/api/github/connect" className="btn-primary self-start">Connect GitHub</a>
          )}
        </section>
      )}

      {asMember.length > 0 && <ReviewBlock title="Reviews from teammates" reviews={asMember} />}
      {asLead.length > 0 && <ReviewBlock title="Reviews as lead" reviews={asLead} />}
    </div>
  );
}
