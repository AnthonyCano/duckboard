"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  accessEmail,
  all,
  COLORS,
  files,
  first,
  getUser,
  joinCode,
  notify,
  requireProject,
  run,
  STATUSES,
  type Status,
} from "@/lib/db";

// Every action is a public POST endpoint: each one checks permissions itself.

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dateOrNull = (v: string) => (DATE.test(v) ? v : null);

async function requireExec() {
  const user = await getUser();
  if (!user.is_exec) throw new Error("Forbidden");
  return user;
}

async function onboardedUser(id: number) {
  return first<{ id: number }>("SELECT id FROM users WHERE id = ? AND name IS NOT NULL", id);
}

async function isOnProject(projectId: number, userId: number) {
  return !!(await first(
    "SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?",
    projectId,
    userId,
  ));
}

async function sprintOf(projectId: number, sprintId: number | null) {
  if (sprintId === null) return null;
  const sprint = await first("SELECT 1 FROM sprints WHERE id = ? AND project_id = ?", sprintId, projectId);
  if (!sprint) throw new Error("Sprint is not on this project");
  return sprintId;
}

// SOW: pdf/doc/docx up to 10 MB, stored in KV under sow/<project id>.
const SOW_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

async function saveSow(projectId: number, file: FormDataEntryValue | null) {
  if (!(file instanceof File) || !file.size) return;
  const type = SOW_TYPES[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!type) throw new Error("The SOW must be a PDF or Word file");
  if (file.size > 10 * 1024 * 1024) throw new Error("The SOW must be 10 MB or smaller");
  await files().put(`sow/${projectId}`, await file.arrayBuffer());
  await run(
    "UPDATE projects SET sow_name = ?, sow_size = ?, sow_type = ? WHERE id = ?",
    file.name.slice(0, 200),
    file.size,
    type,
    projectId,
  );
}

// --- Onboarding ---

// Anyone with the onboarding link (or whose email an exec pre-added) can join by giving their name.
export async function join(form: FormData) {
  const email = await accessEmail();
  const name = text(form, "name").slice(0, 100);
  if (!name) throw new Error("Enter your name");
  const invited = await first("SELECT 1 FROM users WHERE email = ?", email);
  if (!invited && text(form, "code") !== (await joinCode())) {
    throw new Error("This onboarding link is no longer valid. Ask an exec for a new one.");
  }
  await run(
    "INSERT INTO users (email, name) VALUES (?, ?) ON CONFLICT (email) DO UPDATE SET name = excluded.name",
    email,
    name,
  );
  redirect("/");
}

export async function rotateJoinCode() {
  await requireExec();
  await run("UPDATE settings SET value = ? WHERE key = 'join_code'", crypto.randomUUID());
  revalidatePath("/exec");
}

export async function setExec(userId: number, on: boolean) {
  const me = await requireExec();
  if (userId === me.id && !on) throw new Error("You can't remove your own exec role");
  await run("UPDATE users SET is_exec = ? WHERE id = ?", on ? 1 : 0, userId);
  revalidatePath("/exec");
}

// --- Projects ---

// Exec hands a project to a lead. It starts as a draft only the lead and execs can see.
export async function createProject(form: FormData) {
  const me = await requireExec();
  const name = text(form, "name");
  const org = text(form, "org");
  const leadId = Number(form.get("lead"));
  if (!name || !org) throw new Error("Project name and org are required");
  if (!(await onboardedUser(leadId))) throw new Error("Pick a project lead");
  const color = COLORS.includes(text(form, "color")) ? text(form, "color") : COLORS[0];
  const deliverables = form.getAll("deliverable").map((d) => String(d).trim()).filter(Boolean).slice(0, 50);
  const project = (await first<{ id: number }>(
    `INSERT INTO projects (name, org, lead_id, color, scope, deliverables)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
    name.slice(0, 200),
    org.slice(0, 100),
    leadId,
    color,
    text(form, "scope").slice(0, 10_000) || null,
    deliverables.join("\n") || null,
  ))!;
  await run("INSERT INTO project_members (project_id, user_id) VALUES (?, ?)", project.id, leadId);
  await saveSow(project.id, form.get("sow"));
  // Each deliverable starts as a card in To do for the lead to break down and assign.
  for (const [i, title] of deliverables.entries()) {
    await run("INSERT INTO tasks (project_id, title, position) VALUES (?, ?, ?)", project.id, title.slice(0, 500), i + 1);
  }
  if (leadId !== me.id) {
    await notify([leadId], project.id, `You've been assigned to lead "${name}". Build your team, sprints and cards, then publish.`);
  }
  revalidatePath("/", "layout"); // sidebar board list
  redirect(`/projects/${project.id}`);
}

export async function setLead(projectId: number, form: FormData) {
  await requireExec();
  const leadId = Number(form.get("lead"));
  if (!(await onboardedUser(leadId))) throw new Error("Pick a project lead");
  const project = (await first<{ name: string }>("SELECT name FROM projects WHERE id = ?", projectId))!;
  await run("UPDATE projects SET lead_id = ? WHERE id = ?", leadId, projectId);
  await run("INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)", projectId, leadId);
  await notify([leadId], projectId, `You're now the lead of "${project.name}".`);
  revalidatePath("/", "layout");
}

// The lead picks the team from everyone who has onboarded. Checked = on the team.
export async function setTeam(projectId: number, form: FormData) {
  const { project } = await requireProject(projectId, true);
  const picked = new Set(form.getAll("member").map(Number).filter(Number.isInteger));
  if (project.lead_id) picked.add(project.lead_id);
  const valid = (await all<{ id: number }>("SELECT id FROM users WHERE name IS NOT NULL")).filter((u) => picked.has(u.id));
  const before = new Set(
    (await all<{ user_id: number }>("SELECT user_id FROM project_members WHERE project_id = ?", projectId)).map((m) => m.user_id),
  );
  const added = valid.map((u) => u.id).filter((id) => !before.has(id));
  const keep = new Set(valid.map((u) => u.id));
  for (const id of before) {
    if (keep.has(id)) continue;
    // Their cards go back to Unassigned so the lead can hand them to someone else.
    await run("UPDATE tasks SET assignee_id = NULL WHERE project_id = ? AND assignee_id = ?", projectId, id);
    await run("DELETE FROM project_members WHERE project_id = ? AND user_id = ?", projectId, id);
  }
  for (const id of added) {
    await run("INSERT INTO project_members (project_id, user_id) VALUES (?, ?)", projectId, id);
  }
  // Before publishing, the team hears nothing; publishing notifies everyone at once.
  if (project.published_at) await notify(added, projectId, `You've been added to "${project.name}".`);
  revalidatePath("/", "layout");
}

export async function publishProject(projectId: number) {
  const { project, user } = await requireProject(projectId, true);
  if (project.published_at) return;
  await run("UPDATE projects SET published_at = datetime('now') WHERE id = ?", projectId);
  const team = await all<{ user_id: number }>(
    "SELECT user_id FROM project_members WHERE project_id = ? AND user_id != ?",
    projectId,
    user.id,
  );
  await notify(team.map((m) => m.user_id), projectId, `"${project.name}" is live. Check the board for your cards.`);
  revalidatePath("/", "layout");
}

export async function uploadSow(projectId: number, form: FormData) {
  await requireProject(projectId, true);
  await saveSow(projectId, form.get("sow"));
  revalidatePath(`/projects/${projectId}`);
}

export async function removeSow(projectId: number) {
  await requireProject(projectId, true);
  await files().delete(`sow/${projectId}`);
  await run("UPDATE projects SET sow_name = NULL, sow_size = NULL, sow_type = NULL WHERE id = ?", projectId);
  revalidatePath(`/projects/${projectId}`);
}

export async function setArchived(projectId: number, archived: boolean) {
  await requireProject(projectId, true);
  await run("UPDATE projects SET archived = ? WHERE id = ?", archived ? 1 : 0, projectId);
  revalidatePath("/", "layout");
}

// --- Sprints ---

export async function createSprint(projectId: number, form: FormData) {
  await requireProject(projectId, true);
  const name = text(form, "name");
  if (!name) throw new Error("Sprint name is required");
  await run(
    "INSERT INTO sprints (project_id, name, start_date, end_date) VALUES (?, ?, ?, ?)",
    projectId,
    name.slice(0, 100),
    dateOrNull(text(form, "start")),
    dateOrNull(text(form, "end")),
  );
  revalidatePath(`/projects/${projectId}`);
}

export async function deleteSprint(sprintId: number) {
  const sprint = await first<{ project_id: number }>("SELECT project_id FROM sprints WHERE id = ?", sprintId);
  if (!sprint) return;
  await requireProject(sprint.project_id, true);
  await run("DELETE FROM sprints WHERE id = ?", sprintId);
  revalidatePath(`/projects/${sprint.project_id}`);
}

// --- Cards ---

export async function createTask(projectId: number, form: FormData) {
  await requireProject(projectId);
  const title = text(form, "title");
  if (!title) throw new Error("Title is required");
  const status = STATUSES.find((s) => s === text(form, "status")) ?? "todo";
  const sprintId = await sprintOf(projectId, Number(form.get("sprint")) || null);
  await run(
    `INSERT INTO tasks (project_id, title, status, sprint_id, position)
     VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(position), 0) + 1 FROM tasks WHERE project_id = ?1 AND status = ?3))`,
    projectId,
    title.slice(0, 500),
    status,
    sprintId,
  );
  revalidatePath(`/projects/${projectId}`);
}

async function requireTask(taskId: number, manage = false) {
  const task = await first<{ project_id: number }>("SELECT project_id FROM tasks WHERE id = ?", taskId);
  if (!task) throw new Error("Task not found");
  await requireProject(task.project_id, manage);
  return task;
}

export type TaskPatch = {
  status?: Status;
  position?: number;
  assignee_id?: number | null;
  sprint_id?: number | null;
  title?: string;
  description?: string | null;
  due_date?: string | null;
};

// The patch comes straight from the browser: validate every field.
export async function updateTask(taskId: number, patch: TaskPatch) {
  const { project_id } = await requireTask(taskId);
  const sets: string[] = [];
  const args: unknown[] = [];
  const set = (sql: string, value: unknown) => (sets.push(sql), args.push(value));

  if (patch.status !== undefined) {
    if (!STATUSES.includes(patch.status)) throw new Error("Bad status");
    set("status = ?", patch.status);
    set("done_at = CASE WHEN ? = 'done' THEN COALESCE(done_at, datetime('now')) END", patch.status);
  }
  if (patch.position !== undefined) {
    if (!Number.isFinite(patch.position)) throw new Error("Bad position");
    set("position = ?", patch.position);
  }
  if (patch.title !== undefined) {
    const title = String(patch.title).trim();
    if (!title) throw new Error("Title is required");
    set("title = ?", title.slice(0, 500));
  }
  if (patch.description !== undefined) {
    set("description = ?", patch.description ? String(patch.description).slice(0, 10_000) : null);
  }
  if (patch.due_date !== undefined) {
    if (patch.due_date !== null && !DATE.test(patch.due_date)) throw new Error("Bad due date");
    set("due_date = ?", patch.due_date);
  }
  if (patch.sprint_id !== undefined) {
    set("sprint_id = ?", await sprintOf(project_id, patch.sprint_id === null ? null : Number(patch.sprint_id)));
  }
  if (patch.assignee_id !== undefined) {
    const a = patch.assignee_id;
    if (a !== null && !(Number.isInteger(a) && (await isOnProject(project_id, a)))) {
      throw new Error("Assignee is not on this project");
    }
    set("assignee_id = ?", a);
  }
  if (!sets.length) return;
  await run(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`, ...args, taskId);
  revalidatePath(`/projects/${project_id}`);
}

export async function deleteTask(taskId: number) {
  const { project_id } = await requireTask(taskId, true);
  await run("DELETE FROM tasks WHERE id = ?", taskId);
  revalidatePath(`/projects/${project_id}`);
}

// --- Notifications ---

export async function markAllRead() {
  const user = await getUser();
  await run("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL", user.id);
  revalidatePath("/", "layout");
}
