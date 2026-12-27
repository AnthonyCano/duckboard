"use client";

import { useRef, useState } from "react";
import { createProject } from "@/app/actions";
import { encryptFile, MIN_PASSWORD } from "@/lib/sow-crypto";
import type { Person } from "@/lib/db";
import { Plus, Upload, X } from "../icons";
import { Avatar } from "./avatar";
import { termChoices, termLabel, termOf } from "./dates";
import { PersonPicker } from "./person-picker";
import { SowFile, SOW_ACCEPT, sowProblem } from "./sow-file";
import { SowPassword } from "./sow-password";

const TEMPLATES = ["Kickoff meeting with team", "Confirm scope with client", "Set up repo and tools", "First mock presentation", "Final presentation"];

type Row = { id: number; text: string; template?: string };

// Exec-only: start a project. Published goes to a lead now; a draft (scoping, a later term) needs no
// lead and is seen only by execs and the people invited to it. The popover is the modal.
export function NewProject({ people, orgs, colors }: { people: Person[]; orgs: string[]; colors: string[] }) {
  const [lead, setLead] = useState<Person | undefined>();
  const [draft, setDraft] = useState(false);
  const [password, setPassword] = useState("");
  const [rows, setRows] = useState<Row[]>([{ id: 0, text: "" }]);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const nextRow = useRef(1);

  function clearFile() {
    if (fileInput.current) fileInput.current.value = "";
    setFile(null);
    setPassword("");
  }

  // The SOW is encrypted here before the form is sent; the server only accepts ciphertext.
  async function submit(form: FormData) {
    const sow = form.get("sow");
    if (sow instanceof File && sow.size) form.set("sow", await encryptFile(sow, password));
    await createProject(form);
  }
  const needsPassword = !!file && password.length < MIN_PASSWORD;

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
        <Plus />New project
      </button>
      <div id="assign-project" popover="auto" className="modal">
        <form action={submit}>
          <div className="modal-head">
            <h2 className="text-lg font-bold">New project</h2>
            <button type="button" popoverTarget="assign-project" popoverTargetAction="hide" aria-label="Close" className="btn-icon"><X size={18} /></button>
          </div>

          <div className="modal-body max-h-[70vh] overflow-y-auto">
            <div role="radiogroup" aria-label="Status" className="grid grid-cols-2 gap-1 rounded-lg bg-list p-1">
              {[["published", "Published"], ["draft", "Draft"]].map(([value, label]) => (
                <label key={value} className="contents">
                  <input type="radio" name="status" value={value} checked={draft === (value === "draft")} onChange={() => setDraft(value === "draft")} className="peer sr-only" />
                  <span className="grid h-9 cursor-pointer place-items-center rounded-md text-[13px] text-ink-2 transition-[background-color,color,box-shadow] duration-150 hover:text-ink peer-checked:bg-surface peer-checked:font-semibold peer-checked:text-ink peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-accent">{label}</span>
                </label>
              ))}
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="field">Project name<input name="name" required maxLength={200} /></label>
              <label className="field">Client
                <input name="org" maxLength={100} list="orgs" />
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

            {draft && people.some((p) => p.role !== "exec") && (
              <fieldset className="field">
                <legend className="mb-2">Who can see it</legend>
                <ul className="max-h-56 overflow-y-auto rounded-lg border border-line p-1">
                  {people.filter((p) => p.role !== "exec" && p.id !== lead?.id).map((p) => (
                    <li key={p.id}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 font-normal hover:bg-bg">
                        <input type="checkbox" name="viewer" value={p.id} className="h-4 w-4 accent-accent" />
                        <Avatar person={p} size={26} />
                        <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            )}

            <div className="field">
              <span>Scope of work</span>
              {file && <SowFile name={file.name} size={file.size} onReplace={() => fileInput.current?.click()} onRemove={clearFile} />}
              <label className={`${file ? "sr-only" : "flex"} h-16 cursor-pointer items-center justify-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-[#aab3c0] bg-bg text-ink-2 transition-colors duration-150 hover:border-accent hover:text-accent`}>
                <Upload size={18} />Upload SOW
                <input ref={fileInput} type="file" name="sow" accept={SOW_ACCEPT} className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
              </label>
              {fileError && <p role="alert" className="font-normal text-danger">{fileError}</p>}
              {file && <SowPassword value={password} onChange={setPassword} />}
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
            {draft ? (
              <button className="btn-primary" disabled={needsPassword}>Save draft</button>
            ) : (
              <button className="btn-primary" disabled={!lead || needsPassword}>{lead ? `Assign to ${lead.name?.split(" ")[0]}` : "Assign"}</button>
            )}
          </div>
        </form>
      </div>
    </>
  );
}
