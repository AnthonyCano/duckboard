import { notFound } from "next/navigation";
import { addRepo, createSprint, deleteSprint, publishProject, removeRepo, setClosed, setLead, setTeam, startNextTerm } from "@/app/actions";
import Link from "next/link";
import { all, displayName, first, getUser, people, projectAccess, type Person, type Sprint } from "@/lib/db";
import { githubEnv } from "@/lib/github";
import { File, Lock, More, Repeat, Users, Calendar, X } from "../../../icons";
import { Avatar } from "../../avatar";
import { sprintLabel, termLabel } from "../../dates";
import { Breakdown } from "../../progress";
import { PersonPicker } from "../../person-picker";
import { SowFile } from "../../sow-file";
import { SowUpload } from "../../sow-upload";
import { FollowSpace } from "../../follow-space";
import { Board, type Task } from "./board";

const headerBtn = "inline-flex h-[34px] items-center gap-1.5 rounded-lg bg-white/20 px-3 font-semibold text-white hover:bg-white/30";

function ModalHead({ id, title }: { id: string; title: string }) {
  return (
    <div className="modal-head">
      <h2 className="text-lg font-bold">{title}</h2>
      <button popoverTarget={id} popoverTargetAction="hide" aria-label="Close" className="btn-icon"><X size={18} /></button>
    </div>
  );
}

export default async function ProjectPage({ params, searchParams }: PageProps<"/projects/[id]">) {
  const id = Number((await params).id);
  const card = Number((await searchParams).card) || null;
  const user = await getUser();
  const access = await projectAccess(user, id);
  if (!access) notFound();
  const { project, canManage, isExec } = access;

  const locked = !!project.closed_at;
  const [tasks, members, sprints, directory, previous, repos] = await Promise.all([
    all<Task>(
      `SELECT t.id, t.title, t.description, t.status, t.assignee_id, t.sprint_id, t.due_at, t.original_due_at, t.position,
         (SELECT COUNT(*) FROM task_events e WHERE e.task_id = t.id AND e.kind = 'due') AS moves,
         (SELECT COUNT(*) FROM task_comments c WHERE c.task_id = t.id) AS comments
       FROM tasks t WHERE t.project_id = ? ORDER BY t.position`,
      id,
    ),
    all<Person>(
      `SELECT u.id, u.email, u.name FROM project_members m JOIN users u ON u.id = m.user_id
       WHERE m.project_id = ? ORDER BY u.id = ? DESC, u.name COLLATE NOCASE`,
      id,
      project.lead_id,
    ),
    all<Sprint>("SELECT id, name, start_date, end_date FROM sprints WHERE project_id = ? ORDER BY start_date, id", id),
    isExec ? people(project.space_id) : Promise.resolve([]),
    project.previous_id ? first<{ id: number; term: number | null }>("SELECT id, term FROM projects WHERE id = ?", project.previous_id) : null,
    canManage ? all<{ repo: string }>("SELECT repo FROM project_repos WHERE project_id = ? ORDER BY repo", id) : [],
  ]);
  const appSlug = githubEnv().GITHUB_APP_SLUG;
  const lead = members.find((m) => m.id === project.lead_id);
  const memberIds = new Set(members.map((m) => m.id));
  const draft = !project.published_at;
  const sow = project.sow_name ? { name: project.sow_name, size: project.sow_size ?? 0 } : null;
  const deliverables = project.deliverables?.split("\n").filter((d) => d.trim()) ?? [];

  // data-board: the page scrolls sideways (the layout widens to fit) so lists can scroll on their own.
  // The drag library supports one scrolling area plus the page, not a scrolling board around scrolling lists.
  return (
    <div data-board className="flex flex-1 flex-col md:h-dvh md:flex-none" style={{ background: project.color }}>
      {project.space_id !== user.space && <FollowSpace space={project.space_id} />}
      <header className="flex flex-wrap items-center gap-3 bg-black/20 px-5 py-3.5 text-white md:sticky md:left-64 md:w-[calc(100vw-16rem)]">
        <h1 className="text-xl font-bold">{project.name}</h1>
        <span className="rounded-md bg-white/20 px-2 py-0.5 text-xs">{project.org}</span>
        {project.term && <span className="rounded-md bg-white/20 px-2 py-0.5 text-xs">{termLabel(project.term)}</span>}
        {draft && <span className="badge-draft">Draft</span>}
        {locked && <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-semibold text-ink"><Lock size={12} />Closed</span>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex -space-x-1.5">
            {members.slice(0, 6).map((m) => (
              <span key={m.id} className="rounded-full ring-2 ring-black/20"><Avatar person={m} size={30} /></span>
            ))}
            {members.length > 6 && (
              <span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-white/30 text-xs font-semibold ring-2 ring-black/20">+{members.length - 6}</span>
            )}
          </div>
          <button popoverTarget="brief" className={headerBtn}><File />Project brief</button>
          {isExec && !locked && <button popoverTarget="team" className={headerBtn}><Users />Team</button>}
          {canManage && !locked && <button popoverTarget="sprints" className={headerBtn}><Calendar />Sprints</button>}
          <button popoverTarget="menu" className={`${headerBtn} w-[34px] justify-center px-0`} aria-label={canManage ? "Board settings" : "Workload"}><More size={18} /></button>
          {draft && canManage && !locked && (
            <form action={publishProject.bind(null, id)}>
              <button className="h-[34px] rounded-lg bg-white px-3.5 font-bold text-accent hover:bg-accent-soft">Publish to team</button>
            </form>
          )}
        </div>
      </header>

      <Board
        tasks={tasks}
        members={members}
        sprints={sprints}
        projectId={id}
        projectName={project.name}
        canManage={canManage}
        isExec={isExec}
        published={!draft}
        locked={locked}
        me={user.id}
        initialCard={tasks.some((t) => t.id === card) ? card : null}
      />

      <div id="brief" popover="auto" className="modal">
        <ModalHead id="brief" title="Project brief" />
        <div className="modal-body max-h-[70vh] overflow-y-auto">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
            <dt className="text-muted">Org or client</dt><dd>{project.org}</dd>
            {project.term && <><dt className="text-muted">Term</dt><dd>{termLabel(project.term)}</dd></>}
            {previous && (
              <><dt className="text-muted">Previous term</dt><dd><Link href={`/projects/${previous.id}`} className="text-accent hover:underline">{previous.term ? termLabel(previous.term) : "Open"}</Link></dd></>
            )}
            <dt className="text-muted">Project lead</dt><dd>{lead ? displayName(lead) : "None"}</dd>
          </dl>
          <section className="field">
            <h3>Scope of work</h3>
            {project.scope && <p className="font-normal whitespace-pre-wrap">{project.scope}</p>}
            {canManage ? (
              <SowUpload projectId={id} file={sow} />
            ) : sow ? (
              <SowFile name={sow.name} size={sow.size} href={`/projects/${id}/sow`} />
            ) : (
              !project.scope && <p className="font-normal text-muted">No SOW uploaded</p>
            )}
          </section>
          {deliverables.length > 0 && (
            <section className="field">
              <h3>Deliverables</h3>
              <ul className="list-disc pl-5 font-normal">{deliverables.map((d, i) => <li key={i}>{d}</li>)}</ul>
            </section>
          )}
        </div>
      </div>

      {isExec && (
        <div id="team" popover="auto" className="modal">
          <form action={setTeam.bind(null, id)}>
            <ModalHead id="team" title="Team" />
            <ul className="max-h-[60vh] overflow-y-auto px-3 py-3">
              {/* The current team first, lead on top, so the exec sees who's on it without scrolling. */}
              {[...directory].sort((a, b) => Number(b.id === project.lead_id) - Number(a.id === project.lead_id) || Number(memberIds.has(b.id)) - Number(memberIds.has(a.id))).map((p) => (
                <li key={p.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-bg">
                    <input
                      type="checkbox"
                      name="member"
                      value={p.id}
                      defaultChecked={memberIds.has(p.id)}
                      disabled={p.id === project.lead_id}
                      className="h-4 w-4 accent-accent"
                    />
                    <Avatar person={p} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.name}</span>
                      <span className="block truncate text-xs text-muted">{p.email}</span>
                    </span>
                    {p.id === project.lead_id && <span className="text-xs font-semibold text-muted">Lead</span>}
                  </label>
                </li>
              ))}
            </ul>
            <div className="modal-foot">
              <button type="button" popoverTarget="team" popoverTargetAction="hide" className="btn-secondary">Cancel</button>
              <button className="btn-primary">Save team</button>
            </div>
          </form>
        </div>
      )}

      {canManage && (
        <div id="sprints" popover="auto" className="modal">
          <ModalHead id="sprints" title="Sprints" />
          <div className="modal-body">
            {sprints.length > 0 && (
              <ul className="-my-1">
                {sprints.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 border-b border-line py-1.5 last:border-0">
                    <span className="flex-1 font-medium">{sprintLabel(s)}</span>
                    <form action={deleteSprint.bind(null, s.id)}>
                      <button className="btn-icon h-8 w-8 hover:text-danger" aria-label={`Delete ${s.name}`}><X /></button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <form action={createSprint.bind(null, id)} className="flex flex-col gap-3.5">
              <label className="field">Sprint name<input name="name" required maxLength={100} defaultValue={`Sprint ${sprints.length + 1}`} /></label>
              <div className="grid grid-cols-2 gap-3.5">
                <label className="field">Start<input type="date" name="start" required /></label>
                <label className="field">End<input type="date" name="end" required /></label>
              </div>
              <button className="btn-primary self-end">Add sprint</button>
            </form>
          </div>
        </div>
      )}

      <div id="menu" popover="auto" className="modal w-[min(44rem,calc(100vw-2rem))]">
        <ModalHead id="menu" title={canManage ? "Board settings" : "Workload"} />
        <div className="modal-body">
          <section className="flex flex-col gap-2">
            {canManage && <h3 className="font-semibold">Workload</h3>}
            <div className="overflow-x-auto"><Breakdown projectId={id} linkPeople={canManage} /></div>
          </section>
          {canManage && !locked && (
            <section className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">GitHub repositories</h3>
                {appSlug && (
                  <a href={`https://github.com/apps/${appSlug}/installations/new`} target="_blank" rel="noreferrer" className="ml-auto text-sm font-medium text-accent hover:underline">
                    Install the GitHub app
                  </a>
                )}
              </div>
              {repos.length > 0 && (
                <ul>
                  {repos.map((r) => (
                    <li key={r.repo} className="flex items-center gap-2 border-b border-line py-1.5 last:border-0">
                      <a href={`https://github.com/${r.repo}`} target="_blank" rel="noreferrer" className="flex-1 font-medium hover:text-accent hover:underline">{r.repo}</a>
                      <form action={removeRepo.bind(null, id, r.repo)}>
                        <button className="btn-icon h-8 w-8 hover:text-danger" aria-label={`Remove ${r.repo}`}><X /></button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
              <form action={addRepo.bind(null, id)} className="flex items-end gap-2">
                <label className="field flex-1">
                  Repository
                  <input name="repo" required placeholder="owner/repo" spellCheck={false} autoComplete="off" pattern="(https://github\.com/)?[\w.\-]+/[\w.\-]+(\.git)?/?" />
                </label>
                <button className="btn-secondary">Add repository</button>
              </form>
            </section>
          )}
          {isExec && !locked && directory.length > 1 && (
            <section className="flex flex-col gap-2">
              <h3 className="font-semibold">Project lead</h3>
              <form action={setLead.bind(null, id)} className="flex flex-wrap items-center gap-2">
                <div className="w-64"><PersonPicker name="lead" people={directory.filter((p) => p.id !== project.lead_id)} label="Choose a new lead" /></div>
                <button className="btn-secondary">Change lead</button>
              </form>
            </section>
          )}
        </div>
        {isExec && (
          <div className="modal-foot">
            <form action={startNextTerm.bind(null, id)} className="mr-auto">
              <button className="btn-secondary"><Repeat />Start next term</button>
            </form>
            {locked ? (
              <form action={setClosed.bind(null, id, false)}><button className="btn-secondary">Reopen project</button></form>
            ) : (
              <button popoverTarget="close-project" className="btn-danger">Close project</button>
            )}
          </div>
        )}
      </div>

      {isExec && !locked && (
        <div id="close-project" popover="auto" className="modal w-[min(26rem,calc(100vw-2rem))]">
          <div className="modal-body">
            <h2 className="text-lg font-bold text-balance">Close {project.name}?</h2>
            <p className="text-ink-2">The board becomes read-only and its numbers count as final. You can reopen it later.</p>
          </div>
          <div className="modal-foot">
            <button popoverTarget="close-project" popoverTargetAction="hide" className="btn-secondary">Cancel</button>
            <form action={setClosed.bind(null, id, true)}><button className="btn-danger">Close project</button></form>
          </div>
        </div>
      )}
    </div>
  );
}
