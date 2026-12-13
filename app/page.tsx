import Link from "next/link";
import { all, getUser, STATS, type Stats } from "@/lib/db";
import { Progress } from "./progress";

export default async function MyWork() {
  const user = await getUser();
  const tasks = await all<{ id: number; title: string; status: string; due_date: string | null; project_id: number; project: string }>(
    `SELECT t.id, t.title, t.status, t.due_date, t.project_id, p.name AS project
     FROM tasks t JOIN projects p ON p.id = t.project_id
     WHERE t.assignee_id = ? AND t.status != 'done'
     ORDER BY t.due_date IS NULL, t.due_date, t.id`,
    user.id,
  );
  const teams = await all<{ id: number; name: string; org: string } & Stats>(
    `SELECT p.id, p.name, p.org, ${STATS}
     FROM project_members m JOIN projects p ON p.id = m.project_id
     LEFT JOIN tasks t ON t.project_id = p.id
     WHERE m.user_id = ? AND p.archived = 0
     GROUP BY p.id ORDER BY p.name`,
    user.id,
  );
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <h1>My work</h1>
      <h2>Open tasks ({tasks.length})</h2>
      {tasks.length === 0 ? (
        <p className="text-muted">Nothing assigned to you.</p>
      ) : (
        <table>
          <thead><tr><th>Task</th><th>Project</th><th>Status</th><th>Due</th></tr></thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id}>
                <td>{t.title}</td>
                <td><Link href={`/projects/${t.project_id}`} className="underline">{t.project}</Link></td>
                <td>{t.status}</td>
                <td className={t.due_date && t.due_date < today ? "text-red-500" : ""}>{t.due_date ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>My teams</h2>
      {teams.length === 0 ? (
        <p className="text-muted">You&apos;re not on any active project yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((p) => (
            <li key={p.id} className="rounded-lg border border-border p-3">
              <Link href={`/projects/${p.id}`} className="font-medium underline">{p.name}</Link>
              <div className="mb-2 text-xs text-muted">{p.org}</div>
              <Progress {...p} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
