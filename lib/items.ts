// Week items, shared by the app and the inbound email handler (worker.ts), so nothing here
// may import Next.js. Pass the D1 binding in.
import { weekOf } from "../app/(app)/dates";

// One proposed item before it is saved: what was done (or still has to be), and which list.
export type Draft = { body: string; done: boolean };

export const MAX_ITEMS = 90; // D1 allows 100 bound values per statement: 4 shared plus one per item.
export const MAX_BODY = 500;

// Clean a proposed list: trim, cap the length, drop empties and duplicates.
export function cleanDrafts(drafts: unknown): Draft[] {
  if (!Array.isArray(drafts)) return [];
  const seen = new Set<string>();
  const out: Draft[] = [];
  for (const d of drafts) {
    const body = String((d as Draft)?.body ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_BODY);
    if (!body || seen.has(body.toLowerCase())) continue;
    seen.add(body.toLowerCase());
    out.push({ body, done: !!(d as Draft).done });
  }
  return out.slice(0, MAX_ITEMS);
}

// Done items land on this week; to-dos have no week. One statement per kind keeps it to
// two round trips whatever the count.
export async function insertItems(db: D1Database, spaceId: number, userId: number, drafts: Draft[], source: string | null = null) {
  const items = cleanDrafts(drafts);
  const week = weekOf();
  const stmts = [true, false].flatMap((done) => {
    const rows = items.filter((d) => d.done === done);
    if (!rows.length) return [];
    return [db.prepare(
      `INSERT OR IGNORE INTO week_items (space_id, user_id, week, source, body) VALUES ${rows.map((_, i) => `(?1, ?2, ?3, ?4, ?${i + 5})`).join(", ")}`,
    ).bind(spaceId, userId, done ? week : null, source, ...rows.map((r) => r.body))];
  });
  if (stmts.length) await db.batch(stmts);
  return items.length;
}
