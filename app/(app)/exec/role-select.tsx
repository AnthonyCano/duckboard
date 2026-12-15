"use client";

import { setRole } from "@/app/actions";
import type { Role } from "@/lib/db";

// The role as quiet text that opens a menu; picking one saves it.
export function RoleSelect({ userId, name, role }: { userId: number; name: string; role: Role }) {
  return (
    <select
      defaultValue={role}
      onChange={(e) => setRole(userId, e.target.value as Role)}
      aria-label={`Role for ${name}`}
      className="h-8 w-[7.5rem] cursor-pointer border-transparent bg-transparent pl-2 text-ink-2 hover:border-line-strong hover:bg-surface"
    >
      <option value="member">Member</option>
      <option value="exec">Exec</option>
    </select>
  );
}
