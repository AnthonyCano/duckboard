import Link from "next/link";
import { all, getUser, STATS, type Stats } from "@/lib/db";
import { Breakdown, Progress } from "../progress";

export default async function Leading() {
  const user = await getUser();
  // Every project the user has led in this space, including ones handed to someone else.
  const projects = await all<{ id: number; name: string; org: string; color: string; archived: number; published_at: string | null; current: number } & Stats>(
    `SELECT p.id, p.name, p.org, p.color, p.archived, p.published_at, p.lead_id = ?1 AS current, ${STATS}
     FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
     WHERE p.space_id = ?2 AND p.id IN (SELECT project_id FROM project_roles WHERE user_id = ?1 AND role = 'lead')
     GROUP BY p.id ORDER BY p.archived, p.lead_id != ?1, p.term DESC, p.created_at DESC`,
    user.id,
    user.space,
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-7 md:px-12">
      <h1 className="text-2xl leading-10 font-bold text-balance">My teams</h1>
      {projects.length === 0 && <p className="text-muted">You don’t lead any projects.</p>}
      {projects.map((p) => (
        <section key={p.id} className="card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line p-4">
            <div className="flex items-center gap-3">
              <span className="h-3.5 w-3.5 rounded" style={{ background: p.color }} aria-hidden />
              <Link href={`/projects/${p.id}`} className="text-base font-semibold hover:text-accent">{p.name}</Link>
              {p.org && <span className="text-muted">{p.org}</span>}
              {(!!p.archived || !p.current) && <span className="rounded-md bg-list px-2 py-0.5 text-xs font-semibold text-muted">Past</span>}
              {!p.archived && !p.published_at && <span className="badge-draft">Draft</span>}
            </div>
            <div className="max-w-sm"><Progress {...p} /></div>
          </div>
          <div className="overflow-x-auto"><Breakdown projectId={p.id} linkPeople={!!p.current} /></div>
        </section>
      ))}
    </div>
  );
}
