import { all, type Stats } from "@/lib/db";
import { Avatar } from "./avatar";

export function Progress({ total, done, overdue }: Stats) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="h-1.5 overflow-hidden rounded-full bg-[#eef0f3]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-[#1f7a55]" style={{ width: `${pct}%` }} />
      </div>
      <div className="text-muted">
        {done} of {total} done{overdue > 0 && <span className="font-semibold text-danger"> · {overdue} overdue</span>}
      </div>
    </div>
  );
}

// Who on the team has what: the lead's delegation view.
export async function Breakdown({ projectId }: { projectId: number }) {
  const rows = await all<{ id: number; email: string; name: string | null; todo: number; doing: number; review: number; done: number; overdue: number }>(
    `SELECT u.id, u.email, u.name,
       COUNT(CASE WHEN t.status = 'todo' THEN 1 END) AS todo,
       COUNT(CASE WHEN t.status = 'doing' THEN 1 END) AS doing,
       COUNT(CASE WHEN t.status = 'review' THEN 1 END) AS review,
       COUNT(CASE WHEN t.status = 'done' THEN 1 END) AS done,
       COUNT(CASE WHEN t.status != 'done' AND t.due_date < date('now') THEN 1 END) AS overdue
     FROM project_members m JOIN users u ON u.id = m.user_id
     LEFT JOIN tasks t ON t.assignee_id = u.id AND t.project_id = m.project_id
     WHERE m.project_id = ?
     GROUP BY u.id ORDER BY u.name COLLATE NOCASE`,
    projectId,
  );
  return (
    <table>
      <thead><tr><th>Member</th><th>To do</th><th>Doing</th><th>Review</th><th>Done</th><th>Overdue</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td><span className="flex items-center gap-2"><Avatar person={r} size={24} />{r.name ?? r.email}</span></td><td>{r.todo}</td><td>{r.doing}</td><td>{r.review}</td><td>{r.done}</td>
            <td className={r.overdue ? "font-semibold text-danger" : ""}>{r.overdue}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
