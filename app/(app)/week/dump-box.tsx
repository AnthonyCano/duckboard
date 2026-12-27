"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { addText, draftAudio, draftImage, saveDrafts, type AddResult } from "@/app/week-actions";
import { type KpiRef, MAX_BODY } from "@/lib/items";
import { Camera, Check, Loader, Mail, Mic, X } from "../../icons";
import { CaptureError, clock, shrinkImage, startRecording, type Recording } from "./capture";

type Row = { id: number; body: string; done: boolean; kpi?: number | null; amount?: number | null };
type Source = "text" | "audio" | "image";

const plural = (n: number) => `${n} item${n === 1 ? "" : "s"}`;
// Footer buttons: 44px tall on touch, halves of the row on a phone.
const foot = "pointer-coarse:h-11 max-sm:flex-1";

// Type, dictate, record or photograph your week. A clean list saves at once; anything else comes
// back as a list to check first. The textarea is focused on load so dictation apps (Wispr Flow and
// the like) type straight in. Cmd/Ctrl+Enter adds as done.
export function DumpBox({ email, kpis = [] }: { email?: string; kpis?: KpiRef[] } = {}) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  // null: idle. "starting": waiting on the mic prompt. A number: recording since then.
  const [rec, setRec] = useState<null | "starting" | number>(null);
  const [secs, setSecs] = useState(0);
  const recording = useRef<Recording | null>(null);
  const source = useRef<Source>("text");
  const nextId = useRef(0);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const firstRow = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);

  const checking = rows !== null;
  const busy = pending || rec !== null;
  const keep = rows?.filter((r) => r.body.trim()) ?? [];

  // Focus goes back to the box's main input whenever it's free again, and to the first item when
  // the list to check opens.
  useEffect(() => {
    if (!pending) (checking ? firstRow : textarea).current?.focus();
  }, [pending, checking]);

  // The clock on the Stop button.
  useEffect(() => {
    if (typeof rec !== "number") return;
    const t = setInterval(() => setSecs(Math.floor((Date.now() - rec) / 1000)), 250);
    return () => clearInterval(t);
  }, [rec]);

  // Leaving the page mid-recording drops it and frees the mic.
  useEffect(() => () => recording.current?.stop(true), []);

  function apply(r: AddResult, from: Source) {
    if ("error" in r) return setError(r.error);
    if ("drafts" in r) {
      if (!r.drafts.length) return setError("Couldn’t find any items in that.");
      source.current = from;
      setRows(r.drafts.map((d) => ({ ...d, id: nextId.current++ })));
      return;
    }
    if (from === "text") setText("");
    setRows(null);
    setStatus(r.saved ? `Added ${plural(r.saved)}` : "Nothing new to add");
  }

  function run(label: string, from: Source, call: () => Promise<AddResult>) {
    setError("");
    setStatus(label);
    startTransition(async () => {
      let r: AddResult;
      try {
        r = await call();
      } catch (e) {
        r = { error: e instanceof CaptureError ? e.message : "Couldn’t reach duckboard. Try again." };
      }
      startTransition(() => {
        setStatus("");
        apply(r, from);
      });
    });
  }

  function add(done: boolean) {
    if (busy) return;
    if (!text.trim()) return textarea.current?.focus();
    run("Splitting into items…", "text", () => addText(text, done));
  }

  async function toggleRecord() {
    if (recording.current) return recording.current.stop();
    if (rec !== null || pending) return;
    setError("");
    setStatus("");
    setRec("starting");
    try {
      recording.current = await startRecording();
    } catch (e) {
      setRec(null);
      return setError(e instanceof CaptureError ? e.message : "Couldn’t start the microphone.");
    }
    setSecs(0);
    setRec(recording.current.startedAt);
    const file = recording.current.done.catch((e: unknown) => {
      setError(e instanceof CaptureError ? e.message : "Recording stopped unexpectedly.");
      return null;
    });
    file.then((f) => {
      recording.current = null;
      setRec(null);
      if (!f) return;
      const form = new FormData();
      form.set("audio", f);
      run("Transcribing…", "audio", () => draftAudio(form));
    });
  }

  function pickPhoto(file: File | undefined) {
    if (!file || busy) return;
    run("Reading the photo…", "image", async () => {
      const form = new FormData();
      form.set("image", await shrinkImage(file));
      return draftImage(form);
    });
  }

  function save() {
    if (busy || !keep.length) return;
    const from = source.current;
    run("Saving…", from, () => saveDrafts(keep.map(({ body, done, kpi, amount }) => ({ body: body.trim(), done, kpi: done ? kpi ?? null : null, amount: done ? amount ?? null : null }))));
  }

  const edit = (id: number, patch: Partial<Row>) => setRows((rs) => rs && rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  // ponytail: removing a row drops keyboard focus to the page; move it to the next row if people trip on it.
  const remove = (id: number) => setRows((rs) => rs && rs.filter((r) => r.id !== id));
  const modKey = (e: React.KeyboardEvent, then: () => void) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      then();
    }
  };

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex min-h-5 items-center justify-between gap-3">
        {checking ? (
          <h2 className="text-sm font-medium tabular-nums">{plural(keep.length)}</h2>
        ) : (
          <label htmlFor="dump-text" className="text-sm font-medium">Add to your week</label>
        )}
        <p role="status" className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
          {pending ? <Loader size={14} className="shrink-0 animate-spin motion-reduce:animate-none" /> : status && <Check size={14} className="shrink-0 text-ok" />}
          <span className="truncate">{status}</span>
        </p>
      </div>

      {rows ? (
        <ul className="-mx-4 border-y border-line">
          {rows.map((r, i) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-2 border-b border-line px-4 py-1.5 last:border-b-0">
              <button
                type="button"
                aria-pressed={r.done}
                aria-label={`${r.done ? "Done" : "To-do"}: ${r.body}`}
                disabled={pending}
                onClick={() => edit(r.id, { done: !r.done })}
                className="-ml-2 grid size-9 shrink-0 place-items-center rounded-lg pointer-coarse:size-11 [&>span]:transition-colors hover:[&>span]:border-accent"
              >
                <span className={`grid h-5 w-5 place-items-center rounded-md border ${r.done ? "border-ok bg-ok text-white" : "border-line-strong bg-surface"}`}>
                  {r.done && <Check size={14} />}
                </span>
              </button>
              <input
                ref={i === 0 ? firstRow : undefined}
                value={r.body}
                maxLength={MAX_BODY}
                disabled={pending}
                aria-label={`Item ${i + 1}`}
                autoComplete="off"
                onChange={(e) => edit(r.id, { body: e.target.value })}
                onKeyDown={(e) => modKey(e, save)}
                className="h-9 min-w-0 flex-1 border-line pointer-coarse:h-11"
              />
              <button type="button" aria-label={`Remove: ${r.body}`} disabled={pending} onClick={() => remove(r.id)} className="btn-icon -mr-2 shrink-0 hover:text-danger pointer-coarse:size-11">
                <X size={16} />
              </button>
              {kpis.length > 0 && r.done && <KpiPick row={r} index={i} kpis={kpis} disabled={pending} onChange={(patch) => edit(r.id, patch)} />}
            </li>
          ))}
        </ul>
      ) : (
        <textarea
          id="dump-text"
          ref={textarea}
          rows={4}
          maxLength={20000}
          value={text}
          disabled={pending}
          onChange={(e) => {
            setText(e.target.value);
            if (status && !pending) setStatus("");
          }}
          onKeyDown={(e) => modKey(e, () => add(true))}
          className="resize-y"
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        {checking ? (
          <div className="ml-auto flex gap-2 max-sm:w-full">
            <button type="button" disabled={pending} onClick={() => { setRows(null); setError(""); }} className={`btn-ghost ${foot}`}>Discard</button>
            <button type="button" disabled={pending || !keep.length} onClick={save} className={`btn-primary tabular-nums ${foot}`}>Add {plural(keep.length)}</button>
          </div>
        ) : (
          <>
            <div className="flex gap-2 max-sm:w-full">
              <button
                type="button"
                onClick={toggleRecord}
                disabled={pending || rec === "starting"}
                aria-label={typeof rec === "number" ? "Stop recording" : undefined}
                className={`btn-secondary min-w-30 ${foot}`}
              >
                {typeof rec === "number" ? (
                  <>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-danger" aria-hidden />
                    Stop
                    <span className="tabular-nums text-ink-2">{clock(secs)}</span>
                  </>
                ) : (
                  <><Mic className="text-ink-2" />Record</>
                )}
              </button>
              <button type="button" onClick={() => photo.current?.click()} disabled={busy} className={`btn-secondary ${foot}`}>
                <Camera className="text-ink-2" />Photo
              </button>
              <input
                ref={photo}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  pickPhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
            <div className="ml-auto flex gap-2 max-sm:w-full">
              <button type="button" disabled={busy} onClick={() => add(false)} className={`btn-secondary ${foot}`}>Add as to-do</button>
              <button type="button" disabled={busy} onClick={() => add(true)} className={`btn-primary ${foot}`}>Add as done</button>
            </div>
          </>
        )}
      </div>

      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}

      {email && (
        <div className="-mx-4 -mb-4 border-t border-line px-4 py-2">
          <a href={`mailto:${email}`} translate="no" className="inline-flex max-w-full items-center gap-2 text-[13px] break-all text-muted hover:text-ink pointer-coarse:min-h-11">
            <Mail size={14} className="shrink-0" />{email}
          </a>
        </div>
      )}
    </div>
  );
}

// Which of the exec's KPIs a done item counts toward, suggested by the AI and editable here.
// Counts and dollars add the amount to this week; levels and percents set the reading.
function KpiPick({ row, index, kpis, disabled, onChange }: {
  row: Row; index: number; kpis: KpiRef[]; disabled: boolean; onChange: (patch: Partial<Row>) => void;
}) {
  const k = kpis.find((x) => x.id === row.kpi);
  const adds = k?.kind === "count" || k?.kind === "dollars";
  return (
    <div className="flex w-full flex-wrap items-center gap-2 pb-1 pl-9 text-[13px] text-muted pointer-coarse:pl-11">
      <label className="flex items-center gap-2">
        Counts toward
        <select
          value={row.kpi ?? ""}
          disabled={disabled}
          aria-label={`KPI for item ${index + 1}`}
          onChange={(e) => {
            const id = Number(e.target.value) || null;
            const next = kpis.find((x) => x.id === id);
            onChange({ kpi: id, amount: id ? row.amount ?? (next?.kind === "count" ? 1 : null) : null });
          }}
          className="h-8 max-w-56 py-0 text-[13px] text-ink"
        >
          <option value="">No KPI</option>
          {kpis.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      {k && (
        <label className="flex items-center gap-1.5">
          {adds ? "Adds" : "Now"}
          <span className="flex h-8 w-24 items-center rounded-lg border border-line-strong bg-surface focus-within:border-accent">
            {k.kind === "dollars" && <span className="pl-2" aria-hidden>$</span>}
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={k.kind === "percent" ? 100 : undefined}
              value={row.amount ?? ""}
              disabled={disabled}
              aria-label={`Amount for item ${index + 1}`}
              onChange={(e) => onChange({ amount: e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value))) })}
              className="h-full w-full min-w-0 border-0 bg-transparent px-2 text-right font-semibold text-ink tabular-nums outline-none focus:ring-0"
            />
            {k.kind === "percent" && <span className="pr-2" aria-hidden>%</span>}
          </span>
        </label>
      )}
    </div>
  );
}
