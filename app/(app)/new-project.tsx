"use client";

import { useRef, useState } from "react";
import { createProject } from "@/app/actions";
import type { Person } from "@/lib/db";
import { Plus, Upload, X } from "../icons";
import { PersonPicker } from "./person-picker";
import { SowFile, SOW_ACCEPT } from "./sow-file";

// Exec-only: hand a project to a lead. The popover is the modal; no JS needed to open it.
export function NewProject({ people, orgs, colors }: { people: Person[]; orgs: string[]; colors: string[] }) {
  const [lead, setLead] = useState<Person | undefined>();
  const [rows, setRows] = useState([0]);
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const nextRow = useRef(1);

  function clearFile() {
    if (fileInput.current) fileInput.current.value = "";
    setFile(null);
  }

  return (
    <>
      <button popoverTarget="assign-project" className="btn-primary">
        <Plus />Assign project
      </button>
      <div id="assign-project" popover="auto" className="modal">
        <form action={createProject}>
          <div className="modal-head">
            <h2 className="text-lg font-bold">Assign project</h2>
            <button type="button" popoverTarget="assign-project" popoverTargetAction="hide" aria-label="Close" className="btn-icon"><X size={18} /></button>
          </div>

          <div className="modal-body max-h-[70vh] overflow-y-auto">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="field">Project name<input name="name" required maxLength={200} /></label>
              <label className="field">Org or client
                <input name="org" required maxLength={100} list="orgs" />
                <datalist id="orgs">{orgs.map((o) => <option key={o} value={o} />)}</datalist>
              </label>
            </div>

            <div className="field">
              <span>Project lead</span>
              <PersonPicker name="lead" people={people} label="Choose a lead" onPick={setLead} />
            </div>

            <div className="field">
              <span>Scope of work</span>
              {file && <SowFile name={file.name} size={file.size} onReplace={() => fileInput.current?.click()} onRemove={clearFile} />}
              <label className={`${file ? "sr-only" : "flex"} h-16 cursor-pointer items-center justify-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-[#aab3c0] bg-bg text-ink-2 hover:border-accent hover:text-accent`}>
                <Upload size={18} />Upload SOW
                <input ref={fileInput} type="file" name="sow" accept={SOW_ACCEPT} className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
            </div>

            <div className="field">
              <span>Deliverables</span>
              {rows.map((id, i) => (
                <div key={id} className="flex items-center gap-2">
                  <input name="deliverable" aria-label={`Deliverable ${i + 1}`} maxLength={500} className="flex-1 font-normal" />
                  {rows.length > 1 && (
                    <button type="button" aria-label={`Remove deliverable ${i + 1}`} className="btn-icon" onClick={() => setRows(rows.filter((r) => r !== id))}>
                      <X />
                    </button>
                  )}
                </div>
              ))}
              <button type="button" className="btn-ghost btn-sm self-start px-2.5 font-semibold text-accent" onClick={() => setRows([...rows, nextRow.current++])}>
                <Plus />Add deliverable
              </button>
            </div>

            <fieldset className="field">
              <legend className="mb-2">Board color</legend>
              <div className="flex flex-wrap gap-2.5">
                {colors.map((c, i) => (
                  <label key={c}>
                    <input type="radio" name="color" value={c} defaultChecked={i === 0} className="peer sr-only" aria-label={`Color ${i + 1}`} />
                    <span className="block h-7 w-9 cursor-pointer rounded-md ring-accent ring-offset-2 peer-checked:ring-2 peer-focus-visible:ring-2" style={{ background: c }} />
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="modal-foot">
            <button type="button" popoverTarget="assign-project" popoverTargetAction="hide" className="btn-secondary">Cancel</button>
            <button className="btn-primary" disabled={!lead}>{lead ? `Assign to ${lead.name?.split(" ")[0]}` : "Assign"}</button>
          </div>
        </form>
      </div>
    </>
  );
}
