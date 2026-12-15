const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-12-05" -> "Dec 5"
export const shortDate = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

// "Sprint 1 · Dec 15–29"
export function sprintLabel(s: { name: string; start_date: string | null; end_date: string | null }) {
  if (!s.start_date || !s.end_date) return s.name;
  const sameMonth = s.start_date.slice(0, 7) === s.end_date.slice(0, 7);
  return `${s.name} · ${shortDate(s.start_date)}–${sameMonth ? Number(s.end_date.slice(8, 10)) : shortDate(s.end_date)}`;
}

// Terms are UO quarters, stored as year * 10 + quarter: 1 Winter, 2 Spring, 3 Fall (no Summer).
const QUARTERS = ["", "Winter", "Spring", "Fall"];
export const termLabel = (term: number) => `${QUARTERS[term % 10]} ${Math.floor(term / 10)}`;
// Summer months count toward the coming Fall.
export function termOf(d = new Date()) {
  const m = d.getMonth() + 1;
  return d.getFullYear() * 10 + (m <= 3 ? 1 : m <= 6 ? 2 : 3);
}
export const nextTerm = (t: number) => (t % 10 === 3 ? (Math.floor(t / 10) + 1) * 10 + 1 : t + 1);
export const prevTerm = (t: number) => (t % 10 === 1 ? (Math.floor(t / 10) - 1) * 10 + 3 : t - 1);
// Last term, this term and the next two: what a new project can be filed under.
export function termChoices(now = termOf()) {
  return [prevTerm(now), now, nextTerm(now), nextTerm(nextTerm(now))];
}

// Due times are stored in UTC ('YYYY-MM-DD HH:MM:SS') and shown in Pacific time, where the
// clubs are, so server and browser render the same text.
const TZ = "America/Los_Angeles";
const parts = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
// Minutes Pacific is ahead of UTC at this instant (negative).
function offset(d: Date) {
  const p = Object.fromEntries(parts.formatToParts(d).map((x) => [x.type, Number(x.value)]));
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000) / 60000;
}
const fromSql = (sql: string) => new Date(`${sql.replace(" ", "T")}Z`);
export const toSql = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");
export const nowSql = () => toSql(new Date());

// "2026-12-15T17:00" Pacific (a datetime-local value) -> UTC SQL text. Null if malformed.
export function wallToSql(wall: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wall)) return null;
  const guess = new Date(`${wall}:00Z`);
  if (Number.isNaN(guess.getTime())) return null;
  const first = new Date(guess.getTime() - offset(guess) * 60000);
  return toSql(new Date(guess.getTime() - offset(first) * 60000));
}
// UTC SQL text -> "2026-12-15T17:00" Pacific, for a datetime-local input.
export function sqlToWall(sql: string) {
  const d = fromSql(sql);
  return new Date(d.getTime() + offset(d) * 60000).toISOString().slice(0, 16);
}

const dueFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
// "Dec 15, 5 PM" / "Dec 15, 5:30 PM" / "Dec 15" when due at the end of the day (11:59 PM)
export const dueLabel = (sql: string) => dueFmt.format(fromSql(sql)).replace(/, 11:59\sPM$/, "").replace(":00", "");
export const whenLabel = (sql: string) => dueFmt.format(fromSql(sql));

// Monday of the week in Pacific time, "2026-12-14". Exec items and KPI counts are filed by it.
export function weekOf(d = new Date()) {
  const p = new Date(d.getTime() + offset(d) * 60000);
  p.setUTCDate(p.getUTCDate() - ((p.getUTCDay() + 6) % 7));
  return p.toISOString().slice(0, 10);
}
// First day of a term, by termOf's months. A week counts toward the term its Monday is in.
export const termStart = (t: number) => `${Math.floor(t / 10)}-${["", "01", "04", "07"][t % 10]}-01`;
