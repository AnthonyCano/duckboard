import Link from "next/link";
import { all, COLORS, getUser, people, STATS, type Stats } from "@/lib/db";
import { termLabel } from "./dates";
import { EmptyState } from "./empty-state";
import { MyCards } from "./my-cards";
import { NewProject } from "./new-project";

export default async function Boards() {
  const user = await getUser();
  // Execs see every board, leads their drafts, members a board once it is published.
  const boards = await all<{ id: number; name: string; org: string; color: string; published_at: string | null; term: number | null; is_lead: number } & Stats>(
    `SELECT p.id, p.name, p.org, p.color, p.published_at, p.term, p.lead_id = ?1 AS is_lead, ${STATS}
     FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
     WHERE p.archived = 0 AND p.space_id = ?3 AND (
       ?2 OR p.lead_id = ?1
       OR (p.published_at IS NOT NULL AND p.id IN (SELECT project_id FROM project_members WHERE user_id = ?1))
     )
     GROUP BY p.id ORDER BY p.published_at IS NOT NULL, p.term DESC, p.name COLLATE NOCASE`,
    user.id,
    user.is_exec,
    user.space,
  );
  const [directory, orgs] = user.is_exec
    ? await Promise.all([people(user.space), all<{ org: string }>("SELECT DISTINCT org FROM projects WHERE space_id = ? AND org != '' ORDER BY org", user.space)])
    : [[], []];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-7 md:px-12">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl leading-10 font-bold text-balance">Boards</h1>
        {!!user.is_exec && <NewProject people={directory} orgs={orgs.map((o) => o.org)} colors={COLORS} />}
      </header>

      <section className="flex flex-col gap-3.5">
        <h2 className="text-[15px] font-semibold">Your boards</h2>
        {boards.length ? (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-4">
            {boards.map((b) => {
              const pct = b.total ? Math.round((b.done / b.total) * 100) : 0;
              return (
                <li key={b.id}>
                  <Link href={`/projects/${b.id}`} className="card flex flex-col overflow-hidden transition-shadow hover:shadow-md">
                    <span className="flex h-[76px] items-start justify-between gap-2 p-3.5" style={{ background: b.color }}>
                      <span className="text-base font-bold text-white">{b.name}</span>
                      {!b.published_at && <span className="badge-draft">Draft</span>}
                    </span>
                    <span className="flex flex-col gap-2.5 px-3.5 pt-3 pb-3.5">
                      <span className="flex justify-between gap-2 text-xs text-muted">
                        <span className="truncate">{[b.term && termLabel(b.term), b.org, b.is_lead && "You lead"].filter(Boolean).join(" · ")}</span>
                        <span className="shrink-0">{b.done} of {b.total}</span>
                      </span>
                      <span className="h-1.5 overflow-hidden rounded-full bg-[#eef0f3]">
                        <span className="block h-full rounded-full bg-[#1f7a55]" style={{ width: `${pct}%` }} />
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState kind="boards" compact title={user.is_exec ? "No projects have been assigned yet" : "You haven’t been assigned a project yet"} />
        )}
      </section>

      <section className="flex flex-col gap-3.5">
        <h2 className="text-[15px] font-semibold">Your cards</h2>
        <MyCards user={user} compact />
      </section>
    </div>
  );
}
