"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import { type Activity, addComment, cardActivity, createTask, deleteComment, deleteTask, editComment, linkPull, pullRequests, setDue, unlinkPull, updateTask } from "@/app/actions";
import type { Person, Sprint, Status } from "@/lib/db";
import { Calendar, Check, ChevronDown, Clock, Lines, Message, Plus, Pull, Users, X } from "../../../icons";
import { Avatar } from "../../avatar";
import { CopyButton } from "../../copy-button";
import { dueLabel, nowSql, sprintLabel, sqlToWall, whenLabel } from "../../dates";

export type Task = {
  id: number;
  title: string;
  description: string | null;
  status: Status;
  assignee_id: number | null;
  sprint_id: number | null;
  due_at: string | null;
  original_due_at: string | null;
  position: number;
  moves: number;
  comments: number;
};

const LISTS: [Status, string][] = [["todo", "To do"], ["doing", "Doing"], ["review", "Review"], ["done", "Done"]];
const byPosition = (a: Task, b: Task) => a.position - b.position;

const pill = (on: boolean) =>
  `h-[30px] rounded-full px-3 text-[13px] transition-colors duration-150 ${on ? "bg-white font-semibold text-ink" : "bg-white/20 text-white hover:bg-white/30"}`;
const chip = "rounded-md px-[7px] py-0.5 whitespace-nowrap";

type Who = "all" | "none" | number;

// Whose cards the board shows: a button that names the current choice and opens a list of people.
function WhoFilter({ who, setWho, members, me }: { who: Who; setWho: (w: Who) => void; members: Person[]; me: number }) {
  const [open, setOpen] = useState(false);
  const mine = members.find((m) => m.id === me);
  const others = members.filter((m) => m.id !== me);
  const nameOf = (id: number) => members.find((m) => m.id === id)?.name ?? "Someone";
  const label = who === "all" ? "Everyone’s cards" : who === "none" ? "Unassigned cards" : who === me ? "Your cards" : `${nameOf(who)}’s cards`;
  const options: { value: Who; label: string; person?: Person }[] = [
    { value: "all", label: "Everyone’s cards" },
    ...(mine ? [{ value: me, label: "Your cards", person: mine }] : []),
    ...others.map((m) => ({ value: m.id, label: m.name ?? m.email, person: m })),
    { value: "none", label: "Unassigned cards" },
  ];
  return (
    <div
      className="relative"
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}
      onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(false))}
    >
      <button type="button" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen(!open)} className={`${pill(who !== "all")} inline-flex items-center gap-1.5`}>
        {typeof who === "number" && <Avatar person={members.find((m) => m.id === who) ?? { id: who, name: nameOf(who), email: "" }} size={20} />}
        {label}
        <ChevronDown size={14} />
      </button>
      {open && (
        <ul role="listbox" aria-label="Show cards for" className="enter absolute top-full left-0 mt-1.5 max-h-80 w-60 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 text-sm text-ink shadow-[0_12px_28px_rgba(9,30,66,0.22)]">
          {options.map((o) => (
            <li key={String(o.value)} role="option" aria-selected={who === o.value}>
              <button
                type="button"
                autoFocus={who === o.value}
                onClick={() => (setWho(o.value), setOpen(false))}
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2 text-left hover:bg-bg focus-visible:bg-accent-soft focus-visible:outline-none"
              >
                {o.person ? <Avatar person={o.person} size={24} /> : <span className="grid h-6 w-6 place-items-center rounded-full bg-list text-muted"><Users size={14} /></span>}
                <span className="flex-1 truncate">{o.label}</span>
                {who === o.value && <Check className="text-accent" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Board({ projectId, projectName, tasks, members, sprints, canManage, isExec, published, locked, me, initialCard, initialComment }: {
  projectId: number;
  projectName: string;
  tasks: Task[];
  members: Person[];
  sprints: Sprint[];
  canManage: boolean;
  isExec: boolean;
  published: boolean;
  locked: boolean;
  me: number;
  initialCard: number | null;
  initialComment?: number | null;
}) {
  const [, start] = useTransition();
  // Moves show instantly; the server render replaces this once the action finishes.
  const [view, apply] = useOptimistic(tasks, (state, patch: Pick<Task, "id"> & Partial<Task>) =>
    state.map((t) => (t.id === patch.id ? { ...t, ...patch } : t)),
  );
  const [openId, setOpenId] = useState<number | null>(initialCard);
  const [picked, setSprint] = useState<"all" | "none" | number>("all");
  const [who, setWho] = useState<Who>("all");
  const sprintById = new Map(sprints.map((s) => [s.id, s]));
  const memberById = new Map(members.map((m) => [m.id, m]));
  // Backlog only means something once the board has sprints; a deleted sprint falls back to All.
  const sprint = picked === "none" ? (sprints.length ? "none" : "all") : typeof picked === "number" && !sprintById.has(picked) ? "all" : picked;
  const visible = view.filter(
    (t) =>
      (sprint === "all" || (sprint === "none" ? t.sprint_id === null : t.sprint_id === sprint)) &&
      (who === "all" || (who === "none" ? t.assignee_id === null : t.assignee_id === who)),
  );
  const listOf = (status: Status) => visible.filter((t) => t.status === status).sort(byPosition);
  const now = nowSql();

  // Place the card between its new neighbours in the list as the user sees it.
  function onDragEnd({ draggableId, source, destination }: DropResult) {
    if (!destination) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) return;
    const id = Number(draggableId);
    const status = destination.droppableId as Status;
    const list = listOf(status).filter((t) => t.id !== id);
    const prev = list[destination.index - 1]?.position;
    const next = list[destination.index]?.position;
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
      {/* Header rows stay in view at the visible width (viewport minus the sidebar) when the page scrolls sideways. */}
      <div className="relative z-20 flex flex-wrap items-center gap-2 px-5 pt-3 text-[13px] text-white md:sticky md:left-64 md:w-[calc(100vw-16rem)]">
        <span className="opacity-85">Sprint</span>
        <button className={pill(sprint === "all")} onClick={() => setSprint("all")} aria-pressed={sprint === "all"}>All</button>
        {sprints.map((s) => (
          <button key={s.id} className={pill(sprint === s.id)} onClick={() => setSprint(s.id)} aria-pressed={sprint === s.id}>
            {sprintLabel(s)}
          </button>
        ))}
        {sprints.length > 0 && (
          <button className={pill(sprint === "none")} onClick={() => setSprint("none")} aria-pressed={sprint === "none"}>Backlog</button>
        )}
        <span className="mx-1.5 h-5 w-px bg-white/35" aria-hidden />
        <WhoFilter who={who} setWho={setWho} members={members} me={me} />
      </div>

      <DragDropContext onDragEnd={onDragEnd}>
        <div className="flex min-h-0 flex-1 items-start gap-3 overflow-x-auto px-5 pt-4 pb-6 md:overflow-visible">
          {LISTS.map(([status, label]) => {
            const cards = listOf(status);
            return (
              <section key={status} aria-label={label} className="flex w-[272px] shrink-0 flex-col rounded-xl bg-list p-2.5 md:max-h-full">
                <h2 className="flex items-center justify-between px-1.5 pt-0.5 pb-2 font-semibold">
                  {label}<span className="text-xs font-normal text-muted tabular-nums">{cards.length}</span>
                </h2>
                <Droppable droppableId={status}>
                  {(drop, over) => (
                    <ol
                      ref={drop.innerRef}
                      {...drop.droppableProps}
                      className={`-mx-1 min-h-2 rounded-lg px-1 [scrollbar-width:thin] transition-colors md:overflow-y-auto duration-150 ${over.isDraggingOver ? "bg-black/5" : ""}`}
                    >
                      {cards.map((t, index) => {
                        const assignee = t.assignee_id ? memberById.get(t.assignee_id) : undefined;
                        const done = t.status === "done";
                        const overdue = t.due_at && !done && t.due_at < now;
                        const tags = sprints.length > 0 && sprint === "all";
                        return (
                          <Draggable key={t.id} draggableId={String(t.id)} index={index} isDragDisabled={locked}>
                            {(drag, state) => (
                              // Outer element is moved by the library; the inner card lifts and tilts while held.
                              <li
                                ref={drag.innerRef}
                                {...drag.draggableProps}
                                {...drag.dragHandleProps}
                                aria-label={t.title}
                                onClick={() => setOpenId(t.id)}
                                onKeyDown={(e) => e.key === "Enter" && setOpenId(t.id)}
                                className="group mb-2 block cursor-pointer rounded-lg outline-none"
                              >
                                <div
                                  className={`rounded-lg bg-surface px-3 py-2.5 transition-[transform,box-shadow] duration-200 ease-out group-hover:-translate-y-px group-hover:shadow-[0_4px_10px_rgba(9,30,66,0.12)] group-focus-visible:ring-2 group-focus-visible:ring-accent ${
                                    state.isDragging && !state.isDropAnimating
                                      ? "rotate-2 shadow-[0_12px_28px_rgba(9,30,66,0.28)] ring-2 ring-accent/40"
                                      : "shadow-[0_1px_1px_rgba(9,30,66,0.2)]"
                                  }`}
                                >
                                  <span className={`block font-medium break-words ${done ? "text-muted line-through" : ""}`}>{t.title}</span>
                                  {t.due_at || t.description || t.comments > 0 || tags || assignee ? (
                                    <span className="mt-2.5 flex items-center gap-1.5 text-xs">
                                      {tags && (t.sprint_id ? (
                                        <span className={`${chip} bg-accent-soft font-medium text-accent-hover`}>{sprintById.get(t.sprint_id)?.name}</span>
                                      ) : (
                                        <span className={`${chip} bg-[#eef0f3] font-medium text-muted`}>Backlog</span>
                                      ))}
                                      {t.due_at && (
                                        <span className={`${chip} inline-flex items-center gap-1 ${
                                          done ? "bg-ok-soft font-semibold text-ok" : overdue ? "bg-danger-soft font-semibold text-danger" : "bg-[#eef0f3] text-ink-2"
                                        }`}>
                                          {done ? <Check size={12} /> : <Clock size={12} />}{dueLabel(t.due_at)}
                                        </span>
                                      )}
                                      {t.description && <span className="text-muted"><Lines size={14} aria-label="Has description" /></span>}
                                      {t.comments > 0 && (
                                        <span className="inline-flex items-center gap-1 text-muted tabular-nums" aria-label={`${t.comments} comments`}><Message size={13} />{t.comments}</span>
                                      )}
                                      {assignee ? <span className="ml-auto"><Avatar person={assignee} size={24} /></span>
                                        : <span className="ml-auto text-muted">Unassigned</span>}
                                    </span>
                                  ) : (
                                    <span className="mt-2 block text-xs text-muted">Unassigned</span>
                                  )}
                                </div>
                              </li>
                            )}
                          </Draggable>
                        );
                      })}
                      {drop.placeholder}
                    </ol>
                  )}
                </Droppable>
                {!locked && <Composer projectId={projectId} status={status} sprintId={typeof sprint === "number" ? sprint : null} />}
              </section>
            );
          })}
        </div>
      </DragDropContext>

      {openTask && (
        <CardDialog
          key={openTask.id}
          task={openTask}
          projectName={projectName}
          members={members}
          sprints={sprints}
          canManage={canManage}
          isExec={isExec}
          published={published}
          locked={locked}
          me={me}
          focusComment={openTask.id === initialCard ? initialComment ?? null : null}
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
      <button onClick={() => setOpen(true)} className="flex h-[34px] items-center gap-1.5 rounded-lg px-2 text-ink-2 transition-colors duration-150 hover:bg-black/5 hover:text-ink">
        <Plus />Add a card
      </button>
    );
  }
  // The form resets itself after each submit, so you can add several cards in a row.
  return (
    <form action={createTask.bind(null, projectId)} className="enter flex flex-col gap-2">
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

const fieldLabel = "flex flex-col gap-1.5 text-xs font-semibold text-muted";

function CardDialog({ task, projectName, members, sprints, canManage, isExec, published, locked, me, focusComment, onClose }: {
  task: Task;
  projectName: string;
  members: Person[];
  sprints: Sprint[];
  canManage: boolean;
  isExec: boolean;
  published: boolean;
  locked: boolean;
  me: number;
  focusComment: number | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [due, setDueValue] = useState(task.due_at ? sqlToWall(task.due_at) : "");
  useEffect(() => ref.current?.showModal(), []);
  const label = LISTS.find(([s]) => s === task.status)?.[1];
  const close = () => ref.current?.close();
  const dueChanged = due !== (task.due_at ? sqlToWall(task.due_at) : "");
  // After publishing, moving a date that was already set needs a reason.
  const needsReason = dueChanged && published && !!task.original_due_at;
  const moved = task.original_due_at && task.original_due_at !== task.due_at;

  function save(form: FormData) {
    setError(null);
    start(async () => {
      try {
        await updateTask(task.id, {
          title: String(form.get("title")),
          description: String(form.get("description")) || null,
          status: form.get("status") as Status,
          assignee_id: Number(form.get("assignee")) || null,
          sprint_id: Number(form.get("sprint")) || null,
        });
        if (canManage && dueChanged) await setDue(task.id, due || null, String(form.get("reason") ?? ""));
        close();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't save the card");
      }
    });
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && close()} // click on backdrop closes
      aria-labelledby="card-title"
      className="modal w-[min(44rem,calc(100vw-2rem))] focus-visible:outline-none"
    >
      <form action={save}>
        <div className="flex items-start gap-3 px-5 pt-4 pb-3.5">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <input
              id="card-title"
              name="title"
              defaultValue={task.title}
              required
              aria-label="Card title"
              disabled={locked}
              className="-ml-2 h-auto w-[calc(100%+0.5rem)] border-transparent px-2 py-1 text-xl font-bold hover:border-line-strong disabled:bg-transparent"
            />
            <p className="text-[13px] text-muted">
              <CopyButton text={`DB-${task.id}`} label={`Copy card number DB-${task.id}`} className="-mx-1.5 rounded-md px-1.5 py-0.5 font-semibold text-ink-2 tabular-nums hover:bg-list">DB-{task.id}</CopyButton>
              {" · "}{projectName} · <span className="font-semibold text-ink-2">{label}</span>
            </p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="btn-icon"><X size={18} /></button>
        </div>

        <fieldset disabled={locked} className="flex flex-wrap gap-5 px-5 pt-1.5 pb-5">
          <label className="flex min-w-0 flex-[999_1_360px] flex-col gap-2 font-semibold">
            <span className="flex items-center gap-2"><Lines />Description</span>
            <textarea name="description" defaultValue={task.description ?? ""} rows={9} className="resize-y font-normal" />
          </label>
          <div className="flex flex-[1_1_200px] flex-col gap-3.5">
            <label className={fieldLabel}>Assignee
              <select name="assignee" defaultValue={task.assignee_id ?? ""}>
                <option value="">Unassigned</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name ?? m.email}</option>)}
              </select>
            </label>
            <label className={fieldLabel}>List
              <select name="status" defaultValue={task.status}>
                {LISTS.map(([s, l]) => <option key={s} value={s}>{l}</option>)}
              </select>
            </label>
            <label className={fieldLabel}>Sprint
              <select name="sprint" defaultValue={task.sprint_id ?? ""}>
                <option value="">Backlog</option>
                {sprints.map((s) => <option key={s.id} value={s.id}>{sprintLabel(s)}</option>)}
              </select>
            </label>
            <div className={fieldLabel}>
              <label htmlFor="due" className="flex items-center gap-1.5"><Calendar size={13} />Due</label>
              {canManage && !locked ? (
                <input id="due" type="datetime-local" value={due} onChange={(e) => setDueValue(e.target.value)} className="font-normal text-ink" />
              ) : (
                <p id="due" className="text-sm font-normal text-ink">{task.due_at ? dueLabel(task.due_at) : "No due date"}</p>
              )}
              {moved && (
                <p className="font-normal">Originally {dueLabel(task.original_due_at!)} · moved {task.moves === 1 ? "once" : `${task.moves} times`}</p>
              )}
            </div>
            {needsReason && (
              <label className={`${fieldLabel} enter`}>Why is the date changing?
                <textarea name="reason" required rows={3} maxLength={1000} className="resize-y font-normal text-ink" />
              </label>
            )}
          </div>
        </fieldset>

        {error && <p role="alert" className="px-5 pb-3 text-danger">{error}</p>}
        {!locked && (
          <div className="modal-foot">
            {canManage && (
              <button
                type="button"
                className="btn-danger mr-auto px-3"
                onClick={() => confirm(`Delete “${task.title}”?`) && start(async () => {
                  await deleteTask(task.id);
                  close();
                })}
              >
                Delete card
              </button>
            )}
            <button type="button" onClick={close} className="btn-secondary">Cancel</button>
            <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
          </div>
        )}
      </form>
      <CardPulls taskId={task.id} canUnlink={!locked && (canManage || task.assignee_id === me)} locked={locked} />
      <CardActivity taskId={task.id} members={members} sprints={sprints} me={me} isExec={isExec} locked={locked} focus={focusComment} />
    </dialog>
  );
}

type PullRow = Awaited<ReturnType<typeof pullRequests>>[number];
const pullState = (p: PullRow) =>
  p.merged_at ? ["Merged", "bg-accent-soft text-accent-hover"] : p.state === "open" ? ["Open", "bg-ok-soft text-ok"] : ["Closed", "bg-list text-muted"];

// PRs that name this card (DB-12 in the title or branch), plus any pasted here by hand.
function CardPulls({ taskId, canUnlink, locked }: { taskId: number; canUnlink: boolean; locked: boolean }) {
  const [pulls, setPulls] = useState<PullRow[] | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    pullRequests(taskId).then(setPulls);
  }, [taskId]);
  const run = (fn: () => Promise<void>) => start(async () => {
    setError(null);
    try {
      await fn();
      setPulls(await pullRequests(taskId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't link the pull request");
    }
  });
  if (locked && !pulls?.length) return null;

  return (
    <section aria-label="Pull requests" className="flex flex-col gap-3 border-t border-line px-5 pt-4 pb-5">
      <h3 className="flex items-center gap-2 font-semibold"><Pull />Pull requests</h3>
      {!!pulls?.length && (
        <ul className="flex flex-col">
          {pulls.map((p) => {
            const [state, tone] = pullState(p);
            return (
              <li key={`${p.repo}#${p.number}`} className="flex items-center gap-2.5 border-b border-line py-1.5 last:border-0">
                <span className={`w-16 shrink-0 rounded-md px-1.5 py-0.5 text-center text-xs font-semibold ${tone}`}>{state}</span>
                <a href={p.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:text-accent hover:underline">
                  {p.title} <span className="text-muted">{p.repo}#{p.number}{p.login && ` · ${p.login}`}</span>
                </a>
                {canUnlink && (
                  <button type="button" className="btn-icon h-8 w-8 hover:text-danger" aria-label={`Unlink ${p.repo}#${p.number}`} disabled={pending} onClick={() => run(() => unlinkPull(taskId, p.repo, p.number))}>
                    <X />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!locked && (
        <form
          className="flex gap-2"
          action={() => run(async () => {
            await linkPull(taskId, url);
            setUrl("");
          })}
        >
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} required aria-label="Pull request link" placeholder="https://github.com/owner/repo/pull/12" className="min-w-0 flex-1" />
          <button className="btn-secondary btn-sm h-auto" disabled={pending || !url.trim()}>Link</button>
        </form>
      )}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </section>
  );
}

const STATUS_LABEL = Object.fromEntries(LISTS) as Record<string, string>;

// One line per change, in plain words.
function describe(a: Extract<Activity, { type: "event" }>, members: Map<number, Person>, sprints: Map<number, Sprint>) {
  const person = (id: string | null) => (id ? (members.get(Number(id))?.name ?? "someone who left") : "nobody");
  const sprint = (id: string | null) => (id ? (sprints.get(Number(id))?.name ?? "a deleted sprint") : "the backlog");
  switch (a.kind) {
    case "created": return "added this card";
    case "status": return `moved this to ${STATUS_LABEL[a.to ?? ""] ?? a.to}`;
    case "assignee": return a.to ? `assigned this to ${person(a.to)}` : "unassigned this card";
    case "sprint": return `put this in ${sprint(a.to)}`;
    case "due":
      if (!a.to) return "removed the due date";
      return a.from ? `moved the due date from ${dueLabel(a.from)} to ${dueLabel(a.to)}` : `set the due date to ${dueLabel(a.to)}`;
    default: return a.kind;
  }
}

function CardActivity({ taskId, members, sprints, me, isExec, locked, focus }: {
  taskId: number; members: Person[]; sprints: Sprint[]; me: number; isExec: boolean; locked: boolean; focus: number | null;
}) {
  const [items, setItems] = useState<Activity[] | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const memberById = new Map(members.map((m) => [m.id, m]));
  const sprintById = new Map(sprints.map((s) => [s.id, s]));
  const reload = () => cardActivity(taskId).then(setItems);
  useEffect(() => {
    cardActivity(taskId).then(setItems);
  }, [taskId]);
  // Opened from a comment notification: bring that comment into view once the list loads.
  const focused = useRef(false);
  useEffect(() => {
    if (!items || !focus || focused.current) return;
    focused.current = true;
    document.getElementById(`comment-${focus}`)?.scrollIntoView({ block: "center" });
  }, [items, focus]);

  const run = (fn: () => Promise<void>) => start(async () => {
    await fn();
    await reload();
  });

  return (
    <section aria-label="Comments and history" className="flex flex-col gap-4 border-t border-line px-5 pt-4 pb-5">
      <h3 className="flex items-center gap-2 font-semibold"><Message />Comments and history</h3>
      {!locked && (
        <form
          className="flex flex-col gap-2"
          action={() => run(async () => {
            await addComment(taskId, draft);
            setDraft("");
          })}
        >
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} aria-label="Write a comment" className="resize-y" />
          <button className="btn-primary btn-sm self-start" disabled={pending || !draft.trim()}>Comment</button>
        </form>
      )}
      {items === null ? (
        <p className="text-muted">Loading…</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {[...items].reverse().map((a) => {
            const who = a.user_id ? memberById.get(a.user_id) ?? { name: a.name, email: a.email ?? "" } : null;
            const name = who?.name ?? who?.email ?? "Someone";
            if (a.type === "event") {
              return (
                <li key={`e${a.id}`} className="flex gap-2.5 text-[13px] text-ink-2">
                  <span className="w-7 shrink-0" aria-hidden />
                  <div className="min-w-0">
                    <p><span className="font-semibold text-ink">{name}</span> {describe(a, memberById, sprintById)} <span className="text-muted">· {whenLabel(a.at)}</span></p>
                    {a.note && <p className="mt-1 rounded-lg bg-bg px-3 py-2 break-words whitespace-pre-wrap text-ink">{a.note}</p>}
                  </div>
                </li>
              );
            }
            const mine = a.user_id === me;
            return (
              <li key={`c${a.id}`} id={`comment-${a.id}`} className={`flex gap-2.5 ${a.id === focus ? "-mx-2 rounded-lg bg-accent-soft p-2" : ""}`}>
                {who && "id" in who ? <Avatar person={who} size={28} /> : <span className="h-7 w-7 shrink-0 rounded-full bg-list" aria-hidden />}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="text-[13px]"><span className="font-semibold">{name}</span> <span className="text-muted">· {whenLabel(a.at)}{a.edited && " · edited"}</span></p>
                  {editing === a.id ? (
                    <form
                      className="flex flex-col gap-2"
                      action={(f) => run(async () => {
                        await editComment(a.id, String(f.get("body")));
                        setEditing(null);
                      })}
                    >
                      <textarea name="body" defaultValue={a.body} rows={2} autoFocus aria-label="Edit comment" className="resize-y" />
                      <div className="flex gap-1">
                        <button className="btn-primary btn-sm" disabled={pending}>Save</button>
                        <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                      </div>
                    </form>
                  ) : (
                    <p className="rounded-lg bg-surface px-3 py-2 break-words whitespace-pre-wrap shadow-[0_1px_1px_rgba(9,30,66,0.2)]">{a.body}</p>
                  )}
                  {!locked && editing !== a.id && (mine || isExec) && (
                    <div className="flex gap-3 text-xs text-muted">
                      {mine && <button type="button" className="underline-offset-2 hover:text-ink hover:underline" onClick={() => setEditing(a.id)}>Edit</button>}
                      <button
                        type="button"
                        className="underline-offset-2 hover:text-danger hover:underline"
                        onClick={() => confirm("Delete this comment?") && run(() => deleteComment(a.id))}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
