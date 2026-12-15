import "server-only";
import { all, first, type User } from "./db";
import type { KpiKind } from "./seats";

// On time = done no later than the date set when the board was published (original_due_at).
// Cards without a due date don't count toward on-time numbers.
const CARD_STATS = `
  COUNT(t.id) AS cards,
  COUNT(CASE WHEN t.status = 'done' THEN 1 END) AS done,
  COUNT(CASE WHEN t.status = 'done' AND t.original_due_at IS NOT NULL THEN 1 END) AS timed,
  COUNT(CASE WHEN t.status = 'done' AND t.done_at <= t.original_due_at THEN 1 END) AS on_time,
  AVG(CASE WHEN t.status = 'done' AND t.done_at > t.original_due_at
      THEN julianday(t.done_at) - julianday(t.original_due_at) END) AS days_late,
  COUNT(CASE WHEN t.status != 'done' AND t.due_at < datetime('now') THEN 1 END) AS overdue`;

export type CardStats = { cards: number; done: number; timed: number; on_time: number; days_late: number | null; overdue: number };
export type ProjectRow = CardStats & {
  id: number; name: string; term: number | null; color: string; closed_at: string | null;
  role: "lead" | "member"; slipped: number;
};
export type LeadRow = CardStats & { id: number; sprint_cards: number; sprint_done: number; top_share: number | null };

export const rate = (s: { timed: number; on_time: number }) => (s.timed ? s.on_time / s.timed : null);
export const pct = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);

// Who may open whose numbers, inside the viewer's current space:
// yourself; execs see everyone in the space; leads see the people on teams they lead now.
export async function canSeePerson(viewer: User, personId: number) {
  if (personId === viewer.id) return true;
  const inSpace = await first("SELECT 1 FROM space_members WHERE space_id = ? AND user_id = ?", viewer.space, personId);
  if (!inSpace) return false;
  if (viewer.is_exec) return true;
  return !!(await first(
    `SELECT 1 FROM project_members mine
     JOIN project_members theirs ON theirs.project_id = mine.project_id
     JOIN projects p ON p.id = mine.project_id
     WHERE mine.user_id = ? AND mine.role = 'lead' AND theirs.user_id = ? AND p.space_id = ?`,
    viewer.id,
    personId,
    viewer.space,
  ));
}

// Every project the person has been on in this space, with their own cards' numbers.
// Someone who was a member and later led the same project counts as its lead.
export function personProjects(personId: number, spaceId: number) {
  return all<ProjectRow>(
    `SELECT p.id, p.name, p.term, p.color, p.closed_at, r.role, ${CARD_STATS},
       (SELECT COUNT(DISTINCT e.task_id) FROM task_events e JOIN tasks x ON x.id = e.task_id
        WHERE x.project_id = p.id AND x.assignee_id = ?1 AND e.kind = 'sprint'
          AND e.from_value IS NOT NULL AND e.to_value IS NOT NULL) AS slipped
     FROM (SELECT project_id, MIN(role) AS role FROM project_roles WHERE user_id = ?1 GROUP BY project_id) r
     JOIN projects p ON p.id = r.project_id AND p.space_id = ?2
     LEFT JOIN tasks t ON t.project_id = p.id AND t.assignee_id = ?1
     GROUP BY p.id ORDER BY p.term, p.created_at`,
    personId,
    spaceId,
  );
}

// Team numbers for the projects someone led: every card on the board, sprint completion
// (cards in a finished sprint done by its last day) and the biggest share one person held.
export function ledProjects(ids: number[]) {
  if (!ids.length) return Promise.resolve([] as LeadRow[]);
  return all<LeadRow>(
    `SELECT p.id, ${CARD_STATS},
       (SELECT COUNT(*) FROM tasks x JOIN sprints s ON s.id = x.sprint_id
        WHERE x.project_id = p.id AND s.end_date < date('now')) AS sprint_cards,
       (SELECT COUNT(*) FROM tasks x JOIN sprints s ON s.id = x.sprint_id
        WHERE x.project_id = p.id AND s.end_date < date('now') AND x.done_at <= datetime(s.end_date, '+1 day')) AS sprint_done,
       (SELECT MAX(n) * 1.0 / NULLIF(SUM(n), 0) FROM
          (SELECT COUNT(*) AS n FROM tasks x WHERE x.project_id = p.id AND x.assignee_id IS NOT NULL GROUP BY x.assignee_id)) AS top_share
     FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
     WHERE p.id IN (${ids.map(() => "?").join(",")})
     GROUP BY p.id`,
    ...ids,
  );
}

export function sum(rows: CardStats[]): CardStats {
  const late = rows.filter((r) => r.days_late !== null);
  return {
    cards: rows.reduce((n, r) => n + r.cards, 0),
    done: rows.reduce((n, r) => n + r.done, 0),
    timed: rows.reduce((n, r) => n + r.timed, 0),
    on_time: rows.reduce((n, r) => n + r.on_time, 0),
    overdue: rows.reduce((n, r) => n + r.overdue, 0),
    days_late: late.length ? late.reduce((n, r) => n + r.days_late! * (r.timed - r.on_time), 0) / late.reduce((n, r) => n + r.timed - r.on_time, 0) : null,
  };
}

// Execs' own KPIs with what they've logged this term and this week. userId null: every exec in the space.
export type ExecKpi = { id: number; user_id: number; name: string; target: number; kind: KpiKind; total: number | null; this_week: number };
// total: the term so far for kinds that add up, else the latest reading this term (null before the first).
export function execKpis(spaceId: number, week: string, from: string, userId: number | null = null) {
  return all<ExecKpi>(
    `SELECT k.id, k.user_id, k.name, k.target, k.kind,
       CASE WHEN k.kind IN ('level', 'percent')
         THEN (SELECT amount FROM exec_kpi_counts WHERE kpi_id = k.id AND week >= ?3 ORDER BY week DESC LIMIT 1)
         ELSE COALESCE(SUM(CASE WHEN c.week >= ?3 THEN c.amount END), 0) END AS total,
       COALESCE(SUM(CASE WHEN c.week = ?2 THEN c.amount END), 0) AS this_week
     FROM exec_kpis k LEFT JOIN exec_kpi_counts c ON c.kpi_id = k.id
     WHERE k.space_id = ?1 AND (?4 IS NULL OR k.user_id = ?4)
     GROUP BY k.id ORDER BY k.id`,
    spaceId,
    week,
    from,
    userId,
  );
}

export const kpiValue = (kind: KpiKind, n: number) =>
  kind === "dollars" ? `$${n.toLocaleString("en-US")}` : kind === "percent" ? `${n}%` : n.toLocaleString("en-US");
