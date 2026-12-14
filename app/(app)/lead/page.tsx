import Link from "next/link";
import { all, getUser, STATS, type Stats } from "@/lib/db";
import { Breakdown, Progress } from "../progress";

export default async function Leading() {
  const user = await getUser();
  // ponytail: "led in the past" = projects whose lead_id is you, archived included.
  // A lead swapped out mid-project loses it; add a lead-history table if that matters.
  const projects = await all<{ id: number; name: string; org: string; color: string; archived: number; published_at: string | null } & Stats>(
    `SELECT p.id, p.name, p.org, p.color, p.archived, p.published_at, ${STATS}
     FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
     WHERE p.lead_id = ?
     GROUP BY p.id ORDER BY p.archived, p.created_at DESC`,
    user.id,
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-7 md:px-12">
      <h1 className="text-2xl font-bold">Leading</h1>
      {projects.length === 0 && <p className="text-muted">You don&apos;t lead any projects.</p>}
      {projects.map((p) => (
        <section key={p.id} className="card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line p-4">
            <div className="flex items-center gap-3">
              <span className="h-3.5 w-3.5 rounded" style={{ background: p.color }} aria-hidden />
              <Link href={`/projects/${p.id}`} className="text-base font-semibold hover:text-accent">{p.name}</Link>
              <span className="text-muted">{p.org}</span>
              {!!p.archived && <span className="rounded-md bg-list px-2 py-0.5 text-xs font-semibold text-muted">Past</span>}
              {!p.archived && !p.published_at && <span className="badge-draft">Draft</span>}
            </div>
            <div className="max-w-sm"><Progress {...p} /></div>
          </div>
          <div className="overflow-x-auto"><Breakdown projectId={p.id} /></div>
        </section>
      ))}
    </div>
  );
}
