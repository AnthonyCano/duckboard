"use client";

import { useActionState } from "react";
import { addPeople, type AddResult } from "@/app/actions";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Paste UO emails, pick a role per club, add. No links to send: people just sign in.
export function AddPeople({ spaces, current }: { spaces: { id: number; name: string }[]; current: number }) {
  const [result, action, pending] = useActionState<AddResult, FormData>(addPeople, null);
  return (
    <form action={action} className="card flex flex-col gap-4 p-4">
      <label className="field">
        UO emails
        <textarea name="emails" rows={4} required spellCheck={false} className="resize-y font-mono text-[13px]" />
      </label>
      <div className="flex flex-wrap items-end gap-3.5">
        {spaces.map((s) => (
          <label key={s.id} className="field min-w-44 flex-1">{s.name}
            <select name={`space-${s.id}`} defaultValue={s.id === current ? "member" : ""}>
              <option value="">Not included</option>
              <option value="member">Member</option>
              <option value="exec">Exec</option>
            </select>
          </label>
        ))}
        <button className="btn-primary" disabled={pending}>{pending ? "Adding…" : "Add people"}</button>
      </div>
      <div aria-live="polite">
        {result && "error" in result && <p role="alert" className="text-danger">{result.error}</p>}
        {result && "added" in result && (
          <p className="text-ink-2">
            {[
              result.added && `Added ${plural(result.added, "person", "people")}.`,
              result.already && `${plural(result.already, "person was", "people were")} already on duckboard; their roles were updated where needed.`,
              result.skipped.length > 0 && `Skipped ${result.skipped.join(", ")}: only UO addresses can sign in.`,
            ].filter(Boolean).join(" ")}
          </p>
        )}
      </div>
    </form>
  );
}
