// Week items, shared by the app and the inbound email handler (worker.ts), so nothing here
// may import Next.js. Pass the D1 binding in.
import { weekOf } from "../app/(app)/dates";

// One proposed item before it is saved: what was done (or still has to be), and which list.
// A done item can count toward one of the person's KPIs: kpi is its id, amount what it adds
// (counts, dollars) or the reading it sets (levels, percents).
export type Draft = { body: string; done: boolean; kpi?: number | null; amount?: number | null };
export type KpiRef = { id: number; name: string; kind: "count" | "dollars" | "level" | "percent"; target: number };

export const MAX_ITEMS = 90; // D1 allows 100 bound values per statement: 4 shared plus one per item.
export const MAX_BODY = 500;
const MAX_AMOUNT = 10_000_000;

const whole = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_AMOUNT ? v : null);

// Clean a proposed list: trim, cap the length, drop empties and duplicates. A KPI link only
// stays on a done item with an amount.
export function cleanDrafts(drafts: unknown): Draft[] {
  if (!Array.isArray(drafts)) return [];
  const seen = new Set<string>();
  const out: Draft[] = [];
  for (const d of drafts) {
    const body = String((d as Draft)?.body ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_BODY);
    if (!body || seen.has(body.toLowerCase())) continue;
    seen.add(body.toLowerCase());
    const done = !!(d as Draft).done;
    const kpi = whole((d as Draft).kpi);
    const amount = whole((d as Draft).amount);
    out.push(done && kpi && amount !== null ? { body, done, kpi, amount } : { body, done });
  }
  return out.slice(0, MAX_ITEMS);
}

// The person's own KPIs in a space: the only ones their items may count toward.
export async function userKpis(db: D1Database, spaceId: number, userId: number): Promise<KpiRef[]> {
  const { results } = await db.prepare("SELECT id, name, kind, target FROM exec_kpis WHERE space_id = ? AND user_id = ? ORDER BY id").bind(spaceId, userId).all<KpiRef>();
  return results;
}

// What an item does to its KPI's week: counts and dollars add up, levels and percents are the latest reading.
export function kpiWrite(db: D1Database, kind: KpiRef["kind"], kpiId: number, week: string, amount: number, sign: 1 | -1 = 1) {
  return kind === "count" || kind === "dollars"
    ? db.prepare(
        `INSERT INTO exec_kpi_counts (kpi_id, week, amount) VALUES (?1, ?2, MAX(?3, 0))
         ON CONFLICT (kpi_id, week) DO UPDATE SET amount = MAX(amount + ?3, 0)`,
      ).bind(kpiId, week, sign * amount)
    : db.prepare("INSERT INTO exec_kpi_counts (kpi_id, week, amount) VALUES (?1, ?2, ?3) ON CONFLICT (kpi_id, week) DO UPDATE SET amount = ?3").bind(kpiId, week, amount);
}

// Done items land on this week; to-dos have no week. Plain items go in one statement per kind;
// items that count toward a KPI go one by one with their KPI update, in the same batch.
export async function insertItems(db: D1Database, spaceId: number, userId: number, drafts: Draft[], source: string | null = null, kpis: KpiRef[] = []) {
  const items = cleanDrafts(drafts);
  const week = weekOf();
  const kind = new Map(kpis.map((k) => [k.id, k.kind]));
  const linked = items.filter((d) => d.done && d.kpi && kind.has(d.kpi));
  const plain = items.filter((d) => !linked.includes(d));
  const stmts = [true, false].flatMap((done) => {
    const rows = plain.filter((d) => d.done === done);
    if (!rows.length) return [];
    return [db.prepare(
      `INSERT OR IGNORE INTO week_items (space_id, user_id, week, source, body) VALUES ${rows.map((_, i) => `(?1, ?2, ?3, ?4, ?${i + 5})`).join(", ")}`,
    ).bind(spaceId, userId, done ? week : null, source, ...rows.map((r) => r.body))];
  });
  for (const d of linked) {
    stmts.push(
      db.prepare("INSERT INTO week_items (space_id, user_id, week, source, body, kpi_id, kpi_amount) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(spaceId, userId, week, source, d.body, d.kpi, d.amount),
      kpiWrite(db, kind.get(d.kpi!)!, d.kpi!, week, d.amount!),
    );
  }
  if (stmts.length) await db.batch(stmts);
  return items.length;
}
