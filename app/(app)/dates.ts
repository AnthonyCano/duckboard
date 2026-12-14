const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-12-05" -> "Dec 5"
export const shortDate = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

// "Sprint 1 · Dec 15–29"
export function sprintLabel(s: { name: string; start_date: string | null; end_date: string | null }) {
  if (!s.start_date || !s.end_date) return s.name;
  const sameMonth = s.start_date.slice(0, 7) === s.end_date.slice(0, 7);
  return `${s.name} · ${shortDate(s.start_date)}–${sameMonth ? Number(s.end_date.slice(8, 10)) : shortDate(s.end_date)}`;
}
