"use client";

import { addItems } from "@/app/actions";

// Focused on load so dictation (Wispr Flow and the like) types straight in. Cmd/Ctrl+Enter adds as done.
export function DumpBox() {
  return (
    <form action={addItems} className="card flex flex-col gap-3 p-4">
      <label className="field">Add to your week
        <textarea
          name="items"
          rows={4}
          required
          autoFocus
          maxLength={20000}
          className="resize-y font-normal"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit(e.currentTarget.form.querySelector<HTMLButtonElement>("button[value=done]"));
            }
          }}
        />
      </label>
      <div className="flex flex-wrap justify-end gap-2.5">
        <button name="kind" value="todo" className="btn-secondary">Add as to-do</button>
        <button name="kind" value="done" className="btn-primary">Add as done</button>
      </div>
    </form>
  );
}
