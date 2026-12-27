"use client";

import { newPassword } from "@/lib/sow-crypto";

// The SOW's file password: typed or generated. Shown in plain text so it can be copied and shared.
export function SowPassword({ value, onChange, label = "File password" }: { value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <label className="field">
      {label}
      <span className="flex gap-2">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 font-mono text-[13px]"
        />
        <button type="button" className="btn-secondary" onClick={() => onChange(newPassword())}>Generate</button>
      </span>
    </label>
  );
}
