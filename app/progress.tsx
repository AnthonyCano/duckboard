import { all, shortName, type Stats } from "@/lib/db";

export function Progress({ total, done, overdue }: Stats) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="text-xs">
      <div className="h-2 overflow-hidden rounded bg-card" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1 text-muted">
        {done}/{total} done ({pct}%){overdue > 0 && <span className="text-red-500"> · {overdue} overdue</span>}
      </div>
    </div>
  );
}

// Who on the team has what: the lead's delegation view.
export async function Breakdown({ projectId }: { projectId: number }) {
  const rows = await all<{ id: number; email: string; todo: number; doing: number; review: number; done: number; overdue: number }>(
    `SELECT u.id, u.email,
       COUNT(CASE WHEN t.status = 'todo' THEN 1 END) AS todo,
       COUNT(CASE WHEN t.status = 'doing' THEN 1 END) AS doing,
       COUNT(CASE WHEN t.status = 'review' THEN 1 END) AS review,
       COUNT(CASE WHEN t.status = 'done' THEN 1 END) AS done,
       COUNT(CASE WHEN t.status != 'done' AND t.due_date < date('now') THEN 1 END) AS overdue
     FROM project_members m JOIN users u ON u.id = m.user_id
     LEFT JOIN tasks t ON t.assignee_id = u.id AND t.project_id = m.project_id
     WHERE m.project_id = ?
     GROUP BY u.id ORDER BY u.email`,
    projectId,
  );
  return (
    <table>
      <thead><tr><th>Member</th><th>To do</th><th>Doing</th><th>Review</th><th>Done</th><th>Overdue</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{shortName(r.email)}</td><td>{r.todo}</td><td>{r.doing}</td><td>{r.review}</td><td>{r.done}</td>
            <td className={r.overdue ? "text-red-500" : ""}>{r.overdue}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
