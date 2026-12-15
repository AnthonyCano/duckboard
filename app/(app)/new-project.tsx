"use client";

import { useRef, useState } from "react";
import { createProject } from "@/app/actions";
import type { Person } from "@/lib/db";
import { Plus, Upload, X } from "../icons";
import { termChoices, termLabel, termOf } from "./dates";
import { PersonPicker } from "./person-picker";
import { SowFile, SOW_ACCEPT, sowProblem } from "./sow-file";

const TEMPLATES = ["Kickoff meeting with team", "Confirm scope with client", "Set up repo and tools", "First mock presentation", "Final presentation"];

type Row = { id: number; text: string; template?: string };

// Exec-only: hand a project to a lead. The popover is the modal; no JS needed to open it.
export function NewProject({ people, orgs, colors }: { people: Person[]; orgs: string[]; colors: string[] }) {
  const [lead, setLead] = useState<Person | undefined>();
  const [rows, setRows] = useState<Row[]>([{ id: 0, text: "" }]);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const nextRow = useRef(1);

  function clearFile() {
    if (fileInput.current) fileInput.current.value = "";
    setFile(null);
  }

  function pickFile(f: File | undefined) {
    const problem = f ? sowProblem(f) : null;
    setFileError(problem);
    if (problem) clearFile();
    else setFile(f ?? null);
  }

  // Fill the first empty row, or add a new one. The row remembers its template, so editing
  // the text doesn't bring the template back; removing the row does.
  function addTemplate(template: string) {
    const empty = rows.find((r) => !r.text.trim());
    const row = { text: template, template };
    setRows(empty ? rows.map((r) => (r === empty ? { ...r, ...row } : r)) : [...rows, { id: nextRow.current++, ...row }]);
  }
  const unused = TEMPLATES.filter((t) => !rows.some((r) => r.template === t));

  return (
    <>
      <button type="button" popoverTarget="assign-project" className="btn-primary">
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

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="field">
                <span>Project lead</span>
                <PersonPicker name="lead" people={people} label="Choose a lead" onPick={setLead} />
              </div>
              <label className="field">Term
                <select name="term" defaultValue={termOf()}>
                  {termChoices().map((t) => <option key={t} value={t}>{termLabel(t)}</option>)}
                </select>
              </label>
            </div>

            <div className="field">
              <span>Scope of work</span>
              {file && <SowFile name={file.name} size={file.size} onReplace={() => fileInput.current?.click()} onRemove={clearFile} />}
              <label className={`${file ? "sr-only" : "flex"} h-16 cursor-pointer items-center justify-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-[#aab3c0] bg-bg text-ink-2 transition-colors duration-150 hover:border-accent hover:text-accent`}>
                <Upload size={18} />Upload SOW
                <input ref={fileInput} type="file" name="sow" accept={SOW_ACCEPT} className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
              </label>
              {fileError && <p role="alert" className="font-normal text-danger">{fileError}</p>}
            </div>

            <div className="field">
              <span>Deliverables</span>
              {rows.map((row, i) => (
                <div key={row.id} className="flex items-center gap-2">
                  <input
                    name="deliverable"
                    aria-label={`Deliverable ${i + 1}`}
                    maxLength={500}
                    value={row.text}
                    onChange={(e) => setRows(rows.map((r) => (r.id === row.id ? { ...r, text: e.target.value } : r)))}
                    className="flex-1 font-normal"
                  />
                  {rows.length > 1 && (
                    <button type="button" aria-label={`Remove deliverable ${i + 1}`} className="btn-icon" onClick={() => setRows(rows.filter((r) => r.id !== row.id))}>
                      <X />
                    </button>
                  )}
                </div>
              ))}
              <button type="button" className="btn-ghost btn-sm self-start px-2.5 font-semibold text-accent" onClick={() => setRows([...rows, { id: nextRow.current++, text: "" }])}>
                <Plus />Add deliverable
              </button>
              {unused.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {unused.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => addTemplate(t)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-normal text-ink-2 transition-[color,border-color,transform] duration-150 ease-out hover:border-accent hover:text-accent active:scale-[0.97]"
                    >
                      <Plus size={14} />{t}
                    </button>
                  ))}
                </div>
              )}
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
