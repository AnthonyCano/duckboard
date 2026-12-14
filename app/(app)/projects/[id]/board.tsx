"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { createTask, deleteTask, updateTask } from "@/app/actions";
import type { Person, Sprint, Status } from "@/lib/db";
import { Calendar, Check, Clock, Lines, Plus, X } from "../../../icons";
import { Avatar } from "../../avatar";
import { shortDate, sprintLabel } from "../../dates";

export type Task = {
  id: number;
  title: string;
  description: string | null;
  status: Status;
  assignee_id: number | null;
  sprint_id: number | null;
  due_date: string | null;
  position: number;
};

const LISTS: [Status, string][] = [["todo", "To do"], ["doing", "Doing"], ["review", "Review"], ["done", "Done"]];
const byPosition = (a: Task, b: Task) => a.position - b.position;

const pill = (on: boolean) =>
  `h-[30px] rounded-full px-3 text-[13px] ${on ? "bg-white font-semibold text-ink" : "bg-white/20 text-white hover:bg-white/30"}`;

export function Board({ projectId, projectName, tasks, members, sprints, canDelete, initialCard }: {
  projectId: number;
  projectName: string;
  tasks: Task[];
  members: Person[];
  sprints: Sprint[];
  canDelete: boolean;
  initialCard: number | null;
}) {
  const [, start] = useTransition();
  // Moves show instantly; the server render replaces this once the action finishes.
  const [view, apply] = useOptimistic(tasks, (state, patch: Pick<Task, "id"> & Partial<Task>) =>
    state.map((t) => (t.id === patch.id ? { ...t, ...patch } : t)),
  );
  const [dragId, setDragId] = useState<number | null>(null);
  const [overList, setOverList] = useState<Status | null>(null);
  const [openId, setOpenId] = useState<number | null>(initialCard);
  const [sprint, setSprint] = useState<"all" | "none" | number>("all");
  const [who, setWho] = useState<"all" | "none" | number>("all");
  const sprintById = new Map(sprints.map((s) => [s.id, s]));
  const memberById = new Map(members.map((m) => [m.id, m]));
  const visible = view.filter(
    (t) =>
      (sprint === "all" || (sprint === "none" ? t.sprint_id === null : t.sprint_id === sprint)) &&
      (who === "all" || (who === "none" ? t.assignee_id === null : t.assignee_id === who)),
  );
  const today = new Date().toISOString().slice(0, 10);

  // Drop the dragged card into `status`, before card `beforeId` (or at the end).
  function drop(status: Status, beforeId: number | null) {
    const id = dragId;
    setDragId(null);
    setOverList(null);
    if (id === null || id === beforeId) return;
    const list = view.filter((t) => t.status === status && t.id !== id).sort(byPosition);
    const i = beforeId === null ? list.length : list.findIndex((t) => t.id === beforeId);
    const prev = list[i - 1]?.position;
    const next = list[i]?.position;
    const position =
      prev === undefined && next === undefined ? 1
      : prev === undefined ? next! - 1
      : next === undefined ? prev + 1
      : (prev + next) / 2;
    start(async () => {
      apply({ id, status, position });
      await updateTask(id, { status, position });
    });
  }

  const openTask = view.find((t) => t.id === openId);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-5 pt-3 text-[13px] text-white">
        <span className="opacity-85">Sprint</span>
        <button className={pill(sprint === "all")} onClick={() => setSprint("all")} aria-pressed={sprint === "all"}>All</button>
        {sprints.map((s) => (
          <button key={s.id} className={pill(sprint === s.id)} onClick={() => setSprint(s.id)} aria-pressed={sprint === s.id}>
            {sprintLabel(s)}
          </button>
        ))}
        <button className={pill(sprint === "none")} onClick={() => setSprint("none")} aria-pressed={sprint === "none"}>Backlog</button>
        <span className="mx-1.5 h-5 w-px bg-white/35" aria-hidden />
        <label className="flex items-center gap-2">
          <span className="opacity-85">Assignee</span>
          <select
            value={String(who)}
            onChange={(e) => setWho(e.target.value === "all" || e.target.value === "none" ? e.target.value : Number(e.target.value))}
            className={`${pill(who !== "all")} h-[30px] border-0 bg-none pr-3 [&>option]:text-ink`}
          >
            <option value="all">Everyone</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name ?? m.email}</option>)}
            <option value="none">Unassigned</option>
          </select>
        </label>
      </div>

      <div className="flex flex-1 items-start gap-3 overflow-x-auto px-5 pt-4 pb-6">
        {LISTS.map(([status, label]) => {
          const cards = visible.filter((t) => t.status === status).sort(byPosition);
          return (
            <section
              key={status}
              aria-label={label}
              className={`flex max-h-[calc(100vh-10rem)] w-[272px] shrink-0 flex-col gap-2 rounded-xl bg-list p-2.5 ${overList === status ? "ring-2 ring-white" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOverList(status);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverList(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(status, null);
              }}
            >
              <h2 className="flex items-center justify-between px-1.5 py-0.5 font-semibold">
                {label}<span className="text-xs font-normal text-muted">{cards.length}</span>
              </h2>
              <ol className="-m-0.5 flex flex-col gap-2 overflow-y-auto p-0.5">
                {cards.map((t) => {
                  const assignee = t.assignee_id ? memberById.get(t.assignee_id) : undefined;
                  const done = t.status === "done";
                  const overdue = t.due_date && !done && t.due_date < today;
                  return (
                    <li
                      key={t.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", String(t.id)); // Firefox won't drag without data
                        e.dataTransfer.effectAllowed = "move";
                        setDragId(t.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverList(null);
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        drop(status, t.id);
                      }}
                      className={`rounded-lg bg-surface shadow-[0_1px_1px_rgba(9,30,66,0.2)] hover:ring-2 hover:ring-accent ${dragId === t.id ? "opacity-40" : ""}`}
                    >
                      <button onClick={() => setOpenId(t.id)} className="block w-full px-3 py-2.5 text-left">
                        <span className={`block font-medium break-words ${done ? "text-muted line-through" : ""}`}>{t.title}</span>
                        {t.due_date || t.description || t.sprint_id || assignee ? (
                          <span className="mt-2.5 flex items-center gap-1.5 text-xs">
                            {t.sprint_id && sprint === "all" && (
                              <span className="rounded-md bg-accent-soft px-[7px] py-0.5 font-medium text-accent-hover">{sprintById.get(t.sprint_id)?.name}</span>
                            )}
                            {t.due_date && (
                              <span className={`inline-flex items-center gap-1 rounded-md px-[7px] py-0.5 ${
                                done ? "bg-ok-soft font-semibold text-ok" : overdue ? "bg-danger-soft font-semibold text-danger" : "bg-[#eef0f3] text-ink-2"
                              }`}>
                                {done ? <Check size={12} /> : <Clock size={12} />}{shortDate(t.due_date)}
                              </span>
                            )}
                            {t.description && <span className="text-muted"><Lines size={14} aria-label="Has description" /></span>}
                            {assignee && <span className="ml-auto"><Avatar person={assignee} size={24} /></span>}
                          </span>
                        ) : (
                          <span className="mt-2 block text-xs text-muted">Unassigned</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
              <Composer projectId={projectId} status={status} sprintId={typeof sprint === "number" ? sprint : null} />
            </section>
          );
        })}
      </div>

      {openTask && (
        <CardDialog
          key={openTask.id}
          task={openTask}
          projectName={projectName}
          members={members}
          sprints={sprints}
          canDelete={canDelete}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}

function Composer({ projectId, status, sprintId }: { projectId: number; status: Status; sprintId: number | null }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="flex h-[34px] items-center gap-1.5 rounded-lg px-2 text-ink-2 hover:bg-black/5">
        <Plus />Add a card
      </button>
    );
  }
  // The form resets itself after each submit, so you can add several cards in a row.
  return (
    <form action={createTask.bind(null, projectId)} className="flex flex-col gap-2">
      <input type="hidden" name="status" value={status} />
      {sprintId !== null && <input type="hidden" name="sprint" value={sprintId} />}
      <textarea
        name="title"
        required
        autoFocus
        rows={2}
        aria-label="Card title"
        className="resize-none border-0 shadow-[0_1px_1px_rgba(9,30,66,0.2)]"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
          if (e.key === "Escape") setOpen(false);
        }}
      />
      <div className="flex items-center gap-1">
        <button className="btn-primary btn-sm">Add card</button>
        <button type="button" onClick={() => setOpen(false)} className="btn-icon h-8 w-8" aria-label="Cancel"><X /></button>
      </div>
    </form>
  );
}

function CardDialog({ task, projectName, members, sprints, canDelete, onClose }: {
  task: Task;
  projectName: string;
  members: Person[];
  sprints: Sprint[];
  canDelete: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  useEffect(() => ref.current?.showModal(), []);
  const label = LISTS.find(([s]) => s === task.status)?.[1];
  const close = () => ref.current?.close();

  function save(form: FormData) {
    start(async () => {
      await updateTask(task.id, {
        title: String(form.get("title")),
        description: String(form.get("description")) || null,
        status: form.get("status") as Status,
        assignee_id: Number(form.get("assignee")) || null,
        sprint_id: Number(form.get("sprint")) || null,
        due_date: String(form.get("due")) || null,
      });
      close();
    });
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && close()} // click on backdrop closes
      aria-labelledby="card-title"
      className="modal w-[min(44rem,calc(100vw-2rem))]"
    >
      <form action={save}>
        <div className="flex items-start gap-3 px-5 pt-4 pb-3.5">
          <div className="min-w-0 flex-1">
            <input
              id="card-title"
              name="title"
              defaultValue={task.title}
              required
              aria-label="Card title"
              className="-ml-2 h-auto w-full border-transparent px-2 py-1.5 text-xl font-bold hover:border-line-strong"
            />
            <p className="text-[13px] text-muted">{projectName} · <span className="font-semibold text-ink-2">{label}</span></p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="btn-icon"><X size={18} /></button>
        </div>

        <div className="flex flex-wrap gap-5 px-5 pt-1.5 pb-5">
          <label className="flex min-w-0 flex-[999_1_360px] flex-col gap-2 font-semibold">
            <span className="flex items-center gap-2"><Lines />Description</span>
            <textarea name="description" defaultValue={task.description ?? ""} rows={9} className="resize-y font-normal" />
          </label>
          <div className="flex flex-[1_1_200px] flex-col gap-3.5">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted">Assignee
              <select name="assignee" defaultValue={task.assignee_id ?? ""}>
                <option value="">Unassigned</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name ?? m.email}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted">List
              <select name="status" defaultValue={task.status}>
                {LISTS.map(([s, l]) => <option key={s} value={s}>{l}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted">Sprint
              <select name="sprint" defaultValue={task.sprint_id ?? ""}>
                <option value="">Backlog</option>
                {sprints.map((s) => <option key={s.id} value={s.id}>{sprintLabel(s)}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted">
              <span className="flex items-center gap-1.5"><Calendar size={13} />Due date</span>
              <input type="date" name="due" defaultValue={task.due_date ?? ""} />
            </label>
          </div>
        </div>

        <div className="modal-foot">
          {canDelete && (
            <button
              type="button"
              className="btn-danger mr-auto px-3"
              onClick={() => confirm(`Delete "${task.title}"?`) && start(async () => {
                await deleteTask(task.id);
                close();
              })}
            >
              Delete card
            </button>
          )}
          <button type="button" onClick={close} className="btn-secondary">Cancel</button>
          <button className="btn-primary" disabled={pending}>{pending ? "Saving" : "Save"}</button>
        </div>
      </form>
    </dialog>
  );
}
