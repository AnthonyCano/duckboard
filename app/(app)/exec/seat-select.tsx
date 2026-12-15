"use client";

import { setSeat } from "@/app/actions";
import { SEATS } from "@/lib/seats";

// Same quiet select as the role: text that opens a menu; picking one saves it.
export function SeatSelect({ userId, name, seat }: { userId: number; name: string; seat: string | null }) {
  return (
    <select
      defaultValue={seat ?? ""}
      onChange={(e) => setSeat(userId, e.target.value)}
      aria-label={`Seat for ${name}`}
      className={`-ml-2 h-7 cursor-pointer border-transparent bg-transparent pl-2 text-[13px] hover:border-line-strong hover:bg-surface ${seat ? "text-ink-2" : "text-muted"}`}
    >
      <option value="">No seat</option>
      {Object.keys(SEATS).map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}
