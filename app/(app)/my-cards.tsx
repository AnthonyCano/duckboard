import Link from "next/link";
import { all, type User } from "@/lib/db";
import { Clock } from "../icons";
import { dueLabel, nowSql } from "./dates";
import { EmptyState } from "./empty-state";

const LIST = { todo: "To do", doing: "Doing", review: "Review", done: "Done" } as const;

// Open cards assigned to the user, on boards they can see (execs see drafts too).
export async function MyCards({ user, compact }: { user: User; compact?: boolean }) {
  const cards = await all<{
    id: number; title: string; status: keyof typeof LIST; due_at: string | null;
    project_id: number; project: string; color: string; sprint: string | null;
  }>(
    `SELECT t.id, t.title, t.status, t.due_at, t.project_id, p.name AS project, p.color, s.name AS sprint
     FROM tasks t JOIN projects p ON p.id = t.project_id LEFT JOIN sprints s ON s.id = t.sprint_id
     WHERE t.assignee_id = ?1 AND t.status != 'done' AND p.archived = 0 AND p.space_id = ?3
       AND (?2 OR p.published_at IS NOT NULL OR p.lead_id = ?1 OR p.id IN (SELECT project_id FROM project_members WHERE user_id = ?1))
     ORDER BY t.due_at IS NULL, t.due_at, t.id`,
    user.id,
    user.is_exec,
    user.space,
  );
  const now = nowSql();

  if (!cards.length) {
    return <EmptyState kind="cards" title="No cards assigned to you" compact={compact} action={compact ? undefined : { href: "/", label: "View boards" }} />;
  }
  return (
    <ul className="card overflow-hidden">
      {cards.map((c) => {
        const overdue = c.due_at && c.due_at < now;
        return (
          <li key={c.id} className="border-b border-line last:border-0">
            <Link href={`/projects/${c.project_id}?card=${c.id}`} className="flex items-center gap-3.5 px-4 py-3.5 hover:bg-bg">
              <span className="w-1 self-stretch rounded" style={{ background: c.color }} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.title}</span>
                <span className="text-xs text-muted">
                  {c.project} · {LIST[c.status]}{c.sprint && ` · ${c.sprint}`}
                </span>
              </span>
              {c.due_at && (
                <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold ${overdue ? "bg-danger-soft text-danger" : "bg-list text-ink-2"}`}>
                  <Clock size={13} />{overdue ? "Overdue · " : ""}{dueLabel(c.due_at)}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
