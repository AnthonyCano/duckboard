import { notFound } from "next/navigation";
import { addMember, createTask, removeMember, setArchived, setLead } from "@/app/actions";
import { Breakdown } from "@/app/progress";
import { all, getUser, projectAccess, shortName } from "@/lib/db";
import { Board, type Task } from "./board";

export default async function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  const id = Number((await params).id);
  const user = await getUser();
  const access = await projectAccess(user, id);
  if (!access) notFound();
  const { project, canManage } = access;

  const [tasks, members] = await Promise.all([
    all<Task>("SELECT id, title, status, assignee_id, due_date FROM tasks WHERE project_id = ? ORDER BY id", id),
    all<{ id: number; email: string }>(
      "SELECT u.id, u.email FROM project_members m JOIN users u ON u.id = m.user_id WHERE m.project_id = ? ORDER BY u.email",
      id,
    ),
  ]);
  const lead = members.find((m) => m.id === project.lead_id);

  return (
    <>
      <div className="flex flex-wrap items-baseline gap-3">
        <h1>{project.name}</h1>
        <span className="text-sm text-muted">
          {project.org} · lead {lead ? shortName(lead.email) : "none"}
          {!!project.archived && " · archived"}
        </span>
      </div>

      <form action={createTask.bind(null, id)} className="my-4 flex flex-wrap gap-2">
        <input name="title" placeholder="New task" required className="min-w-60 flex-1" aria-label="Task title" />
        <select name="assignee" aria-label="Assignee" defaultValue="">
          <option value="">Unassigned</option>
          {members.map((m) => <option key={m.id} value={m.id}>{shortName(m.email)}</option>)}
        </select>
        <input type="date" name="due" aria-label="Due date" />
        <button>Add</button>
      </form>

      <Board tasks={tasks} members={members} canDelete={canManage} />

      <h2>Who&apos;s doing what</h2>
      <Breakdown projectId={id} />

      {canManage && (
        <>
          <h2>Team</h2>
          <ul className="mb-3 flex flex-wrap gap-2 text-sm">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-1 rounded border border-border px-2 py-1">
                {m.email}
                {m.id !== project.lead_id && (
                  <form action={removeMember.bind(null, id, m.id)}>
                    <button className="border-0 px-1 text-muted" aria-label={`Remove ${m.email}`}>×</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-6">
            <form action={addMember.bind(null, id)} className="flex gap-2">
              <input type="email" name="email" placeholder="teammate@gmail.com" required aria-label="Member email" />
              <button>Add member</button>
            </form>
            {!!user.is_exec && (
              <form action={setLead.bind(null, id)} className="flex gap-2">
                <input type="email" name="lead" placeholder="new lead's email" required aria-label="Lead email" />
                <button>Change lead</button>
              </form>
            )}
            <form action={setArchived.bind(null, id, !project.archived)}>
              <button>{project.archived ? "Unarchive" : "Archive project"}</button>
            </form>
          </div>
        </>
      )}
    </>
  );
}
