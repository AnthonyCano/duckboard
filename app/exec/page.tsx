import Link from "next/link";
import { notFound } from "next/navigation";
import { createProject, setExec } from "../actions";
import { all, getUser, shortName, STATS, type Stats } from "@/lib/db";
import { Progress } from "../progress";

export default async function Exec() {
  const user = await getUser();
  if (!user.is_exec) notFound();

  const [projects, people] = await Promise.all([
    all<{ id: number; name: string; org: string; archived: number; lead: string | null } & Stats>(
      `SELECT p.id, p.name, p.org, p.archived, u.email AS lead, ${STATS}
       FROM projects p LEFT JOIN users u ON u.id = p.lead_id LEFT JOIN tasks t ON t.project_id = p.id
       GROUP BY p.id ORDER BY p.archived, p.org, p.name`,
    ),
    all<{ id: number; email: string; is_exec: number; projects: number } & Stats>(
      `SELECT u.id, u.email, u.is_exec,
         (SELECT COUNT(*) FROM project_members m JOIN projects p ON p.id = m.project_id
          WHERE m.user_id = u.id AND p.archived = 0) AS projects,
         ${STATS}
       FROM users u LEFT JOIN tasks t ON t.assignee_id = u.id
       GROUP BY u.id ORDER BY u.email`,
    ),
  ]);

  const active = projects.filter((p) => !p.archived);
  const sum = (k: keyof Stats) => active.reduce((n, p) => n + p[k], 0);
  const kpis = [
    ["Active projects", active.length],
    ["Open tasks", sum("total") - sum("done")],
    ["Done last 7 days", sum("done_7d")],
    ["Overdue", sum("overdue")],
  ] as const;

  return (
    <>
      <h1>Exec overview</h1>
      <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpis.map(([label, value]) => (
          <div key={label} className="rounded-lg bg-card p-3">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <h2>Projects</h2>
      <table>
        <thead><tr><th>Project</th><th>Org</th><th>Lead</th><th className="w-48">Progress</th><th>Done 7d</th></tr></thead>
        <tbody>
          {projects.map((p) => (
            <tr key={p.id} className={p.archived ? "text-muted" : ""}>
              <td><Link href={`/projects/${p.id}`} className="underline">{p.name}</Link>{!!p.archived && " (archived)"}</td>
              <td>{p.org}</td>
              <td>{p.lead ? shortName(p.lead) : "—"}</td>
              <td><Progress {...p} /></td>
              <td className="tabular-nums">{p.done_7d}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>People</h2>
      <table>
        <thead><tr><th>Person</th><th>Active projects</th><th>Open</th><th>Done</th><th>Done 7d</th><th>Overdue</th><th>Exec</th></tr></thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id}>
              <td>{p.email}</td>
              <td className="tabular-nums">{p.projects}</td>
              <td className="tabular-nums">{p.total - p.done}</td>
              <td className="tabular-nums">{p.done}</td>
              <td className="tabular-nums">{p.done_7d}</td>
              <td className={`tabular-nums ${p.overdue ? "text-red-500" : ""}`}>{p.overdue}</td>
              <td>
                <form action={setExec.bind(null, p.id, !p.is_exec)}>
                  <button disabled={p.id === user.id} className="text-xs">{p.is_exec ? "Exec ✓" : "Make exec"}</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>New project</h2>
      <form action={createProject} className="flex flex-wrap gap-2">
        <input name="name" placeholder="Project name" required aria-label="Project name" />
        <input name="org" placeholder="AISA, QuackHacks, Tech Team, client…" required list="orgs" aria-label="Org or client" />
        <datalist id="orgs">
          {[...new Set(projects.map((p) => p.org))].map((o) => <option key={o} value={o} />)}
        </datalist>
        <input type="email" name="lead" placeholder="lead@gmail.com" required aria-label="Lead email" />
        <button>Create</button>
      </form>
    </>
  );
}
