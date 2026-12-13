import Link from "next/link";
import { all, getUser, STATS, type Stats } from "@/lib/db";
import { Breakdown, Progress } from "../progress";

export default async function Leading() {
  const user = await getUser();
  // ponytail: "led in the past" = projects whose lead_id is you, archived included.
  // A lead swapped out mid-project loses it; add a lead-history table if that matters.
  const projects = await all<{ id: number; name: string; org: string; archived: number } & Stats>(
    `SELECT p.id, p.name, p.org, p.archived, ${STATS}
     FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
     WHERE p.lead_id = ?
     GROUP BY p.id ORDER BY p.archived, p.created_at DESC`,
    user.id,
  );

  return (
    <>
      <h1>Projects you lead</h1>
      {projects.length === 0 && <p className="mt-4 text-muted">You don&apos;t lead any projects.</p>}
      {projects.map((p) => (
        <section key={p.id} className="mt-6 rounded-lg border border-border p-4">
          <div className="mb-2 flex items-baseline gap-3">
            <Link href={`/projects/${p.id}`} className="text-lg font-medium underline">{p.name}</Link>
            <span className="text-sm text-muted">{p.org}{!!p.archived && " · past"}</span>
          </div>
          <Progress {...p} />
          <div className="mt-3"><Breakdown projectId={p.id} /></div>
        </section>
      ))}
    </>
  );
}
