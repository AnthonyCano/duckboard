"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { first, getUser, requireProject, run, STATUSES, upsertUser, type Status } from "@/lib/db";

// Every action is a public POST endpoint: each one checks permissions itself.

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function requireExec() {
  const user = await getUser();
  if (!user.is_exec) throw new Error("Forbidden");
  return user;
}

async function isOnProject(projectId: number, userId: number) {
  return !!(await first(
    "SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?",
    projectId,
    userId,
  ));
}

export async function createProject(form: FormData) {
  await requireExec();
  const name = text(form, "name");
  const org = text(form, "org");
  const leadEmail = text(form, "lead");
  if (!name || !org || !leadEmail) throw new Error("Name, org and lead are required");
  const lead = await upsertUser(leadEmail);
  const project = await first<{ id: number }>(
    "INSERT INTO projects (name, org, lead_id) VALUES (?, ?, ?) RETURNING id",
    name,
    org,
    lead.id,
  );
  await run("INSERT INTO project_members (project_id, user_id) VALUES (?, ?)", project!.id, lead.id);
  redirect(`/projects/${project!.id}`);
}

export async function setExec(userId: number, on: boolean) {
  const me = await requireExec();
  if (userId === me.id && !on) throw new Error("You can't remove your own exec role");
  await run("UPDATE users SET is_exec = ? WHERE id = ?", on ? 1 : 0, userId);
  revalidatePath("/exec");
}

export async function setLead(projectId: number, form: FormData) {
  await requireExec();
  const lead = await upsertUser(text(form, "lead"));
  await run("UPDATE projects SET lead_id = ? WHERE id = ?", lead.id, projectId);
  await run("INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)", projectId, lead.id);
  revalidatePath(`/projects/${projectId}`);
}

export async function addMember(projectId: number, form: FormData) {
  await requireProject(projectId, true);
  const email = text(form, "email");
  if (!email.includes("@")) throw new Error("Enter an email");
  const user = await upsertUser(email);
  await run("INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)", projectId, user.id);
  revalidatePath(`/projects/${projectId}`);
}

export async function removeMember(projectId: number, userId: number) {
  await requireProject(projectId, true);
  await run("DELETE FROM project_members WHERE project_id = ? AND user_id = ?", projectId, userId);
  revalidatePath(`/projects/${projectId}`);
}

export async function setArchived(projectId: number, archived: boolean) {
  await requireProject(projectId, true);
  await run("UPDATE projects SET archived = ? WHERE id = ?", archived ? 1 : 0, projectId);
  revalidatePath(`/projects/${projectId}`);
}

export async function createTask(projectId: number, form: FormData) {
  await requireProject(projectId);
  const title = text(form, "title");
  if (!title) throw new Error("Title is required");
  const assignee = Number(form.get("assignee")) || null;
  if (assignee && !(await isOnProject(projectId, assignee))) throw new Error("Assignee is not on this project");
  await run(
    "INSERT INTO tasks (project_id, title, assignee_id, due_date) VALUES (?, ?, ?, ?)",
    projectId,
    title,
    assignee,
    text(form, "due") || null,
  );
  revalidatePath(`/projects/${projectId}`);
}

async function requireTask(taskId: number, manage = false) {
  const task = await first<{ project_id: number }>("SELECT project_id FROM tasks WHERE id = ?", taskId);
  if (!task) throw new Error("Task not found");
  await requireProject(task.project_id, manage);
  return task;
}

export async function updateTask(taskId: number, patch: { status?: Status; assignee_id?: number | null }) {
  const { project_id } = await requireTask(taskId);
  if (patch.status !== undefined) {
    if (!STATUSES.includes(patch.status)) throw new Error("Bad status");
    await run(
      `UPDATE tasks SET status = ?1,
         done_at = CASE WHEN ?1 = 'done' THEN COALESCE(done_at, datetime('now')) END
       WHERE id = ?2`,
      patch.status,
      taskId,
    );
  }
  if (patch.assignee_id !== undefined) {
    const a = patch.assignee_id;
    if (a !== null && !(await isOnProject(project_id, a))) throw new Error("Assignee is not on this project");
    await run("UPDATE tasks SET assignee_id = ? WHERE id = ?", a, taskId);
  }
  revalidatePath(`/projects/${project_id}`);
}

export async function deleteTask(taskId: number) {
  const { project_id } = await requireTask(taskId, true);
  await run("DELETE FROM tasks WHERE id = ?", taskId);
  revalidatePath(`/projects/${project_id}`);
}
