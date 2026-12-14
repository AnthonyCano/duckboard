"use client";

import { useState } from "react";
import type { Person } from "@/lib/db";
import { Check } from "../icons";
import { Avatar } from "./avatar";

// Pick one person by face and name. Submits as a hidden input; `onPick` lets the parent react (e.g. button label).
export function PersonPicker({ name, people, label, onPick }: {
  name: string;
  people: Person[];
  label: string;
  onPick?: (p: Person) => void;
}) {
  const [picked, setPicked] = useState<Person | undefined>();
  const [open, setOpen] = useState(false);
  return (
    <div
      className="relative"
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}
      onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(false))}
    >
      <input type="hidden" name={name} value={picked?.id ?? ""} />
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-11 w-full items-center gap-2.5 rounded-lg border border-line-strong bg-surface px-3 text-left font-normal transition-colors duration-150 hover:border-accent"
      >
        {picked ? <><Avatar person={picked} size={28} /><span className="flex-1 font-medium">{picked.name}</span></>
          : <span className="flex-1 text-muted">{label}</span>}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <ul role="listbox" aria-label={label} className="enter absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-lg">
          {people.map((p) => (
            <li key={p.id} role="option" aria-selected={picked?.id === p.id}>
              <button
                type="button"
                autoFocus={picked ? picked.id === p.id : p === people[0]}
                onClick={() => {
                  setPicked(p);
                  setOpen(false);
                  onPick?.(p);
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left font-normal hover:bg-bg focus:bg-accent-soft focus:outline-none"
              >
                <Avatar person={p} size={28} />
                <span className="flex-1">{p.name}</span>
                {picked?.id === p.id && <Check className="text-accent" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
