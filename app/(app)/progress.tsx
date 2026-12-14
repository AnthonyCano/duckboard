import Link from "next/link";
import { all, first, type Stats } from "@/lib/db";
import { githubStats } from "@/lib/github";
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
// Leads and execs also get GitHub columns, to compare teammates, once the project has repos or linked PRs.
export async function Breakdown({ projectId, linkPeople = false }: { projectId: number; linkPeople?: boolean }) {
  const rows = await all<{ id: number; email: string; name: string | null; login: string | null; todo: number; doing: number; review: number; done: number; overdue: number }>(
    `SELECT u.id, u.email, u.name, (SELECT login FROM github_accounts g WHERE g.user_id = u.id) AS login,
       COUNT(CASE WHEN t.status = 'todo' THEN 1 END) AS todo,
       COUNT(CASE WHEN t.status = 'doing' THEN 1 END) AS doing,
       COUNT(CASE WHEN t.status = 'review' THEN 1 END) AS review,
       COUNT(CASE WHEN t.status = 'done' THEN 1 END) AS done,
       COUNT(CASE WHEN t.status != 'done' AND t.due_at < datetime('now') THEN 1 END) AS overdue
     FROM project_members m JOIN users u ON u.id = m.user_id
     LEFT JOIN tasks t ON t.assignee_id = u.id AND t.project_id = m.project_id
     WHERE m.project_id = ?
     GROUP BY u.id ORDER BY u.name COLLATE NOCASE`,
    projectId,
  );
  const showGithub =
    linkPeople &&
    !!(await first(
      "SELECT 1 FROM project_repos WHERE project_id = ?1 UNION SELECT 1 FROM gh_pulls p JOIN tasks t ON t.id = p.task_id WHERE t.project_id = ?1",
      projectId,
    ));
  // ponytail: one query per teammate; teams are under ten people
  const gh = showGithub ? await Promise.all(rows.map((r) => (r.login ? githubStats(r.login, [projectId]) : null))) : [];
  return (
    <table className="whitespace-nowrap">
      <thead>
        <tr>
          <th>Member</th><th>To do</th><th>Doing</th><th>Review</th><th>Done</th><th>Overdue</th>
          {showGithub && <><th>PRs merged</th><th>Reviews</th><th>Commits</th></>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.id}>
            <td>
              <span className="flex items-center gap-2">
                <Avatar person={r} size={24} />
                {linkPeople ? <Link href={`/people/${r.id}`} className="hover:text-accent hover:underline">{r.name ?? r.email}</Link> : (r.name ?? r.email)}
              </span>
            </td><td>{r.todo}</td><td>{r.doing}</td><td>{r.review}</td><td>{r.done}</td>
            <td className={r.overdue ? "font-semibold text-danger" : ""}>{r.overdue}</td>
            {showGithub && (gh[i] ? <><td>{gh[i].merged}</td><td>{gh[i].reviews}</td><td>{gh[i].commits}</td></> : <td colSpan={3} className="text-muted">No GitHub linked</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
