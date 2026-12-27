"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  accessEmail,
  all,
  COLORS,
  files,
  first,
  getUser,
  notify,
  requireProject,
  type Role,
  run,
  SPACE_COOKIE,
  SPACES,
  STATUSES,
  type Status,
} from "@/lib/db";
import { approverIds, canOpenSow, sowApprovers } from "@/lib/sow";
import { isEncrypted } from "@/lib/sow-crypto";
import { cardPulls, linkPullByUrl, weekPulls } from "@/lib/github";
import { insertItems } from "@/lib/items";
import { CRITERIA, REVIEW_SPACE, reviewSlots } from "@/lib/reviews";
import { KINDS, type KpiKind, SEATS } from "@/lib/seats";
import { termChoices, wallToSql, weekOf } from "./(app)/dates";

// Every action is a public POST endpoint: each one checks permissions itself.

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dateOrNull = (v: string) => (DATE.test(v) ? v : null);

// Exec of the given space (default: the one the user is looking at).
async function requireExec(spaceId?: number) {
  const user = await getUser();
  if (user.roles[spaceId ?? user.space] !== "exec") throw new Error("Forbidden");
  return user;
}

async function inSpace(userId: number, spaceId: number) {
  return !!(await first(
    "SELECT 1 FROM space_members s JOIN users u ON u.id = s.user_id WHERE s.user_id = ? AND s.space_id = ? AND u.name IS NOT NULL",
    userId,
    spaceId,
  ));
}

// Put someone on a project as lead or member, or take them off (null). The old row is
// ended, not deleted, so their history stays.
async function setProjectRole(projectId: number, userId: number, role: "lead" | "member" | null) {
  await run(
    "UPDATE project_roles SET ended_at = datetime('now') WHERE project_id = ?1 AND user_id = ?2 AND ended_at IS NULL AND role IS NOT ?3",
    projectId,
    userId,
    role,
  );
  if (role) await run("INSERT OR IGNORE INTO project_roles (project_id, user_id, role) VALUES (?, ?, ?)", projectId, userId, role);
}

async function isOnProject(projectId: number, userId: number) {
  return !!(await first(
    "SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?",
    projectId,
    userId,
  ));
}

function writable(project: { closed_at: string | null }) {
  if (project.closed_at) throw new Error("This project is closed");
}

async function sprintOf(projectId: number, sprintId: number | null) {
  if (sprintId === null) return null;
  const sprint = await first("SELECT 1 FROM sprints WHERE id = ? AND project_id = ?", sprintId, projectId);
  if (!sprint) throw new Error("Sprint is not on this project");
  return sprintId;
}

// SOW: pdf/doc/docx/md up to 10 MB, stored in KV under sow/<project id>.
const SOW_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown; charset=utf-8",
};

// The first uploader owns the SOW: with the lead, the only people who open it without approval.
async function saveSow(projectId: number, file: FormDataEntryValue | null, uploaderId: number) {
  if (!(file instanceof File) || !file.size) return;
  const type = SOW_TYPES[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!type) throw new Error("The SOW must be a PDF, Word or Markdown file");
  if (file.size > 10 * 1024 * 1024 + 64) throw new Error("The SOW must be 10 MB or smaller");
  const bytes = await file.arrayBuffer();
  // Encrypted in the browser (lib/sow-crypto.ts); a plain file never gets stored.
  if (!isEncrypted(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 64)))) throw new Error("The SOW must be encrypted before upload");
  await files().put(`sow/${projectId}`, bytes);
  await run(
    "UPDATE projects SET sow_name = ?, sow_size = ?, sow_type = ?, sow_owner = COALESCE(sow_owner, ?) WHERE id = ?",
    file.name.slice(0, 200),
    file.size,
    type,
    uploaderId,
    projectId,
  );
}

// --- Onboarding ---

const ROLES: Role[] = ["member", "exec"];

// People get in only after an exec adds their email (Invite people). Joining just sets their name.
export async function join(form: FormData) {
  const email = await accessEmail();
  const name = text(form, "name").slice(0, 100);
  const user = await first<{ id: number; name: string | null }>("SELECT id, name FROM users WHERE email = ?", email);
  const spaces = user ? await all<{ space_id: number }>("SELECT space_id FROM space_members WHERE user_id = ? ORDER BY space_id", user.id) : [];
  if (!user || !spaces.length) throw new Error("Ask an exec to add your email");
  if (!name && !user.name) throw new Error("Enter your name");
  if (name) await run("UPDATE users SET name = ? WHERE id = ?", name, user.id);
  (await cookies()).set(SPACE_COOKIE, String(spaces[0].space_id));
  redirect("/");
}

// Only UO addresses can sign in (the Cloudflare Access policy), so only those can be added.
const SIGN_IN_DOMAIN = "uoregon.edu";
export type AddResult = { added: number; already: number; skipped: string[] } | { error: string } | null;

// Pull sign-in addresses out of whatever was pasted. Separators are optional: every address ends in
// "@uoregon.edu", so a chunk is cut after each one ("a@uoregon.edub@uoregon.edu" is two people).
// A lookalike domain ("x@uoregon.edu.evil.com") or another domain ends up in skipped.
function readEmails(text: string) {
  const domain = `@${SIGN_IN_DOMAIN}`;
  const ok = new Set<string>();
  const skipped = new Set<string>();
  for (const chunk of text.toLowerCase().split(/[\s,;<>"'()[\]]+/)) {
    let rest = chunk;
    for (let at = rest.indexOf(domain); at > 0; at = rest.indexOf(domain)) {
      const local = rest.slice(0, at);
      const after = rest.slice(at + domain.length);
      if (/^[.\-]/.test(after) || !/^[a-z0-9._%+-]+$/.test(local)) break;
      ok.add(local + domain);
      rest = after;
    }
    if (rest.includes("@")) skipped.add(rest);
  }
  return { ok: [...ok], skipped: [...skipped] };
}

// Execs add people by email with a role in each club they run. People sign in with that email
// and land in the right clubs. Adding never demotes an exec. Emails can be pasted one per line,
// comma or space separated, quoted CSV, straight from an email's To: line ("Ana <a@uoregon.edu>"),
// or even run together with no separator.
export async function addPeople(_prev: AddResult, form: FormData): Promise<AddResult> {
  const me = await getUser();
  const roles = SPACES.map((s) => [s.id, text(form, `space-${s.id}`)] as const).filter(([, r]) => ROLES.includes(r as Role));
  if (!roles.length) return { error: "Pick a role in at least one club" };
  if (roles.some(([spaceId]) => me.roles[spaceId] !== "exec")) return { error: "You can only add people to clubs you run" };
  const { ok, skipped } = readEmails(String(form.get("emails") ?? ""));
  if (!ok.length && !skipped.length) return { error: "Paste at least one email" };
  if (ok.length > 200) return { error: "Add up to 200 people at a time" };
  let added = 0;
  let already = 0;
  for (const email of ok) {
    const user = (await first<{ id: number }>("INSERT INTO users (email) VALUES (?) ON CONFLICT (email) DO UPDATE SET email = email RETURNING id", email))!;
    let isNew = false;
    for (const [spaceId, role] of roles) {
      const before = await first<{ role: Role }>("SELECT role FROM space_members WHERE space_id = ? AND user_id = ?", spaceId, user.id);
      await run(
        `INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, ?)
         ON CONFLICT (space_id, user_id) DO UPDATE SET role = CASE WHEN role = 'exec' THEN 'exec' ELSE excluded.role END`,
        spaceId,
        user.id,
        role,
      );
      if (!before) isNew = true;
    }
    if (isNew) added++;
    else already++;
  }
  revalidatePath("/invite");
  revalidatePath("/exec");
  return { added, already, skipped };
}

// Take back someone who was added but hasn't signed in yet, from the clubs this exec runs.
export async function removePending(userId: number) {
  const me = await getUser();
  const user = await first<{ name: string | null }>("SELECT name FROM users WHERE id = ?", userId);
  if (!user || user.name) throw new Error("They’ve already joined; remove them on Exec overview");
  for (const s of SPACES) {
    if (me.roles[s.id] === "exec") await run("DELETE FROM space_members WHERE space_id = ? AND user_id = ?", s.id, userId);
  }
  await run("DELETE FROM users WHERE id = ? AND name IS NULL AND NOT EXISTS (SELECT 1 FROM space_members WHERE user_id = ?)", userId, userId);
  revalidatePath("/invite");
}

// Add someone from the current space to another space you also run, as a member.
export async function addToSpace(userId: number, spaceId: number) {
  const me = await requireExec(spaceId);
  if (!(await inSpace(userId, me.space))) throw new Error("Forbidden");
  await run("INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, 'member') ON CONFLICT DO NOTHING", spaceId, userId);
  revalidatePath("/exec");
}

// Change someone's role in the current space, or remove them from it (null).
export async function setRole(userId: number, role: Role | null) {
  const me = await requireExec();
  if (userId === me.id) throw new Error("You can’t change your own role");
  if (role && !ROLES.includes(role)) throw new Error("Bad role");
  if (role) {
    await run("UPDATE space_members SET role = ? WHERE space_id = ? AND user_id = ?", role, me.space, userId);
  } else {
    // Leaving a space takes them off its current teams; their history stays.
    const current = await all<{ project_id: number }>(
      "SELECT m.project_id FROM project_members m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? AND p.space_id = ?",
      userId,
      me.space,
    );
    for (const { project_id } of current) {
      await run("UPDATE tasks SET assignee_id = NULL WHERE project_id = ? AND assignee_id = ?", project_id, userId);
      await setProjectRole(project_id, userId, null);
    }
    await run("DELETE FROM space_members WHERE space_id = ? AND user_id = ?", me.space, userId);
  }
  revalidatePath("/", "layout");
}

// Opening a board from the other space (a notification, a link) moves the sidebar there.
export async function followSpace(spaceId: number) {
  const me = await getUser();
  if (!me.roles[spaceId] || me.space === spaceId) return;
  (await cookies()).set(SPACE_COOKIE, String(spaceId), { maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function setSpace(spaceId: number) {
  const me = await getUser();
  if (!me.roles[spaceId]) throw new Error("Forbidden");
  (await cookies()).set(SPACE_COOKIE, String(spaceId), { maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  redirect("/");
}

// --- Projects ---

// Exec hands a project to a lead. It starts as a draft only the lead and execs can see.
export async function createProject(form: FormData) {
  const me = await requireExec();
  const name = text(form, "name");
  const org = text(form, "org");
  const draft = text(form, "status") === "draft";
  const leadId = Number(form.get("lead")) || null;
  const term = Number(form.get("term"));
  if (!name) throw new Error("Project name is required");
  if (!termChoices().includes(term)) throw new Error("Pick a term");
  // A draft can wait for its lead; a published project goes to one now.
  if (leadId ? !(await inSpace(leadId, me.space)) : !draft) throw new Error("Pick a project lead");
  const color = COLORS.includes(text(form, "color")) ? text(form, "color") : COLORS[0];
  const deliverables = form.getAll("deliverable").map((d) => String(d).trim()).filter(Boolean).slice(0, 50);
  const project = (await first<{ id: number }>(
    `INSERT INTO projects (space_id, term, name, org, lead_id, color, scope, deliverables, published_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? THEN NULL ELSE datetime('now') END) RETURNING id`,
    me.space,
    term,
    name.slice(0, 200),
    org.slice(0, 100),
    leadId,
    color,
    text(form, "scope").slice(0, 10_000) || null,
    deliverables.join("\n") || null,
    draft ? 1 : 0,
  ))!;
  if (leadId) await setProjectRole(project.id, leadId, "lead");
  // People invited to a draft (say, after signing an NDA) see it; execs always do.
  const viewers = draft ? [...new Set(form.getAll("viewer").map(Number))].filter((id) => id && id !== leadId) : [];
  for (const id of viewers) if (await inSpace(id, me.space)) await setProjectRole(project.id, id, "member");
  await saveSow(project.id, form.get("sow"), me.id);
  // Each deliverable starts as a card in To do for the lead to break down and assign.
  for (const [i, title] of deliverables.entries()) {
    await run("INSERT INTO tasks (project_id, title, position) VALUES (?, ?, ?)", project.id, title.slice(0, 500), i + 1);
  }
  if (leadId && leadId !== me.id) {
    await notify([leadId], project.id, draft ? `You’ve been made lead of the draft “${name}”.` : `You’ve been assigned to lead “${name}”. Set up sprints and cards.`);
  }
  if (viewers.length) await notify(viewers, project.id, `You’ve been invited to the draft “${name}”.`);
  revalidatePath("/", "layout"); // sidebar board list
  redirect(`/projects/${project.id}`);
}

// The old lead stays on the team as a member.
export async function setLead(projectId: number, form: FormData) {
  const { project, isExec } = await requireProject(projectId);
  if (!isExec) throw new Error("Forbidden");
  const leadId = Number(form.get("lead"));
  if (!(await inSpace(leadId, project.space_id))) throw new Error("Pick a project lead");
  if (leadId === project.lead_id) return;
  if (project.lead_id) await setProjectRole(projectId, project.lead_id, "member");
  await setProjectRole(projectId, leadId, "lead");
  await run("UPDATE projects SET lead_id = ? WHERE id = ?", leadId, projectId);
  await notify([leadId], projectId, `You’re now the lead of “${project.name}”.`);
  revalidatePath("/", "layout");
}

// Execs pick the team from everyone in the board's space. Checked = on the team.
export async function setTeam(projectId: number, form: FormData) {
  const { project, isExec } = await requireProject(projectId);
  if (!isExec) throw new Error("Forbidden");
  const picked = new Set(form.getAll("member").map(Number).filter(Number.isInteger));
  if (project.lead_id) picked.add(project.lead_id);
  const valid = (
    await all<{ id: number }>(
      "SELECT u.id FROM users u JOIN space_members s ON s.user_id = u.id WHERE s.space_id = ? AND u.name IS NOT NULL",
      project.space_id,
    )
  ).filter((u) => picked.has(u.id));
  const before = new Set(
    (await all<{ user_id: number }>("SELECT user_id FROM project_members WHERE project_id = ?", projectId)).map((m) => m.user_id),
  );
  const added = valid.map((u) => u.id).filter((id) => !before.has(id));
  const keep = new Set(valid.map((u) => u.id));
  for (const id of before) {
    if (keep.has(id)) continue;
    // Their cards go back to Unassigned so the lead can hand them to someone else.
    await run("UPDATE tasks SET assignee_id = NULL WHERE project_id = ? AND assignee_id = ?", projectId, id);
    await setProjectRole(projectId, id, null);
  }
  for (const id of added) await setProjectRole(projectId, id, "member");
  // Before publishing, the team hears nothing; publishing notifies everyone at once.
  if (project.published_at) await notify(added, projectId, `You’ve been added to “${project.name}”.`);
  revalidatePath("/", "layout");
}

export async function publishProject(projectId: number) {
  const { project, user } = await requireProject(projectId, true);
  if (project.published_at) return;
  if (!project.lead_id) throw new Error("Pick a project lead first");
  await run("UPDATE projects SET published_at = datetime('now') WHERE id = ?", projectId);
  const team = await all<{ user_id: number }>(
    "SELECT user_id FROM project_members WHERE project_id = ? AND user_id != ?",
    projectId,
    user.id,
  );
  await notify(team.map((m) => m.user_id), projectId, `“${project.name}” is live. Check the board for your cards.`);
  revalidatePath("/", "layout");
}

// An existing SOW is replaced or removed only by its uploader or the lead, who can already open it.
async function requireSowKeeper(projectId: number) {
  const access = await requireProject(projectId, true);
  const { project, user } = access;
  if (project.sow_name && user.id !== project.sow_owner && user.id !== project.lead_id) throw new Error("Only the uploader or the lead can change the SOW");
  return access;
}

export async function uploadSow(projectId: number, form: FormData) {
  const { user } = await requireSowKeeper(projectId);
  await saveSow(projectId, form.get("sow"), user.id);
  revalidatePath(`/projects/${projectId}`);
}

// Removing the file ends every grant and open request; the open log stays.
export async function removeSow(projectId: number) {
  await requireSowKeeper(projectId);
  await files().delete(`sow/${projectId}`);
  await run("UPDATE projects SET sow_name = NULL, sow_size = NULL, sow_type = NULL, sow_owner = NULL WHERE id = ?", projectId);
  await run("DELETE FROM sow_grants WHERE project_id = ?", projectId);
  await run("UPDATE sow_requests SET closed_at = datetime('now'), outcome = 'denied' WHERE project_id = ? AND closed_at IS NULL", projectId);
  revalidatePath(`/projects/${projectId}`);
}

export async function requestSowAccess(projectId: number) {
  const { project, user } = await requireProject(projectId);
  if (!project.sow_name || (await canOpenSow(user.id, project))) return;
  const made = await run("INSERT OR IGNORE INTO sow_requests (project_id, user_id) VALUES (?, ?)", projectId, user.id);
  if (made.meta.changes) {
    const to = approverIds(await sowApprovers(project)).filter((id) => id !== user.id);
    await notify(to, projectId, `${user.name} asked to open the SOW for “${project.name}”.`, `/projects/${projectId}?brief=1`);
  }
  revalidatePath(`/projects/${projectId}`);
}

// Every approver role must say yes; any one no closes the request.
export async function decideSowRequest(requestId: number, approve: boolean) {
  const req = await first<{ project_id: number; user_id: number }>("SELECT project_id, user_id FROM sow_requests WHERE id = ? AND closed_at IS NULL", requestId);
  if (!req) return;
  const { project, user } = await requireProject(req.project_id);
  const approvers = await sowApprovers(project);
  if (!approverIds(approvers).includes(user.id)) throw new Error("Forbidden");
  await run("INSERT OR REPLACE INTO sow_approvals (request_id, approver_id, approved) VALUES (?, ?, ?)", requestId, user.id, approve ? 1 : 0);
  if (!approve) {
    await run("UPDATE sow_requests SET closed_at = datetime('now'), outcome = 'denied' WHERE id = ?", requestId);
    await notify([req.user_id], project.id, `Your request to open the SOW for “${project.name}” was declined.`);
  } else {
    const yes = new Set((await all<{ approver_id: number }>("SELECT approver_id FROM sow_approvals WHERE request_id = ? AND approved = 1", requestId)).map((a) => a.approver_id));
    if (approvers.every((a) => a.id !== null && yes.has(a.id))) {
      await run("INSERT OR IGNORE INTO sow_grants (project_id, user_id) VALUES (?, ?)", project.id, req.user_id);
      await run("UPDATE sow_requests SET closed_at = datetime('now'), outcome = 'granted' WHERE id = ?", requestId);
      await notify([req.user_id], project.id, `You can now open the SOW for “${project.name}”. Ask its uploader for the file password.`, `/projects/${project.id}?brief=1`);
    }
  }
  revalidatePath(`/projects/${project.id}`);
}

export async function revokeSowAccess(projectId: number, userId: number) {
  await requireSowKeeper(projectId);
  await run("DELETE FROM sow_grants WHERE project_id = ? AND user_id = ?", projectId, userId);
  revalidatePath(`/projects/${projectId}`);
}

// Execs close a project when the term ends: the board goes read-only and its numbers are final.
export async function setClosed(projectId: number, closed: boolean) {
  const { project, isExec } = await requireProject(projectId);
  if (!isExec) throw new Error("Forbidden");
  await run(
    "UPDATE projects SET closed_at = ?, archived = ? WHERE id = ?",
    closed ? new Date().toISOString().slice(0, 19).replace("T", " ") : null,
    closed ? 1 : 0,
    projectId,
  );
  if (closed) {
    const team = await all<{ user_id: number }>("SELECT user_id FROM project_members WHERE project_id = ?", projectId);
    await notify(
      team.map((m) => m.user_id),
      projectId,
      project.space_id === REVIEW_SPACE ? `“${project.name}” is closed. Review your teammates.` : `“${project.name}” is closed.`,
      project.space_id === REVIEW_SPACE ? "/reviews" : null,
    );
  }
  revalidatePath("/", "layout");
}

// --- Sprints ---

export async function createSprint(projectId: number, form: FormData) {
  writable((await requireProject(projectId, true)).project);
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
  writable((await requireProject(sprint.project_id, true)).project);
  await run("DELETE FROM sprints WHERE id = ?", sprintId);
  revalidatePath(`/projects/${sprint.project_id}`);
}

// --- Cards ---

async function logEvent(taskId: number, userId: number, kind: string, from: unknown = null, to: unknown = null, note: string | null = null) {
  await run(
    "INSERT INTO task_events (task_id, user_id, kind, from_value, to_value, note) VALUES (?, ?, ?, ?, ?, ?)",
    taskId,
    userId,
    kind,
    from === null ? null : String(from),
    to === null ? null : String(to),
    note,
  );
}

export async function createTask(projectId: number, form: FormData) {
  const { user, project } = await requireProject(projectId);
  writable(project);
  const title = text(form, "title");
  if (!title) throw new Error("Title is required");
  const status = STATUSES.find((s) => s === text(form, "status")) ?? "todo";
  const sprintId = await sprintOf(projectId, Number(form.get("sprint")) || null);
  const task = (await first<{ id: number }>(
    `INSERT INTO tasks (project_id, title, status, sprint_id, position)
     VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(position), 0) + 1 FROM tasks WHERE project_id = ?1 AND status = ?3)) RETURNING id`,
    projectId,
    title.slice(0, 500),
    status,
    sprintId,
  ))!;
  await logEvent(task.id, user.id, "created");
  revalidatePath(`/projects/${projectId}`);
}

type TaskRow = {
  id: number; project_id: number; title: string; status: Status; assignee_id: number | null;
  sprint_id: number | null; due_at: string | null; original_due_at: string | null;
};

async function requireTask(taskId: number, manage = false) {
  const task = await first<TaskRow>(
    "SELECT id, project_id, title, status, assignee_id, sprint_id, due_at, original_due_at FROM tasks WHERE id = ?",
    taskId,
  );
  if (!task) throw new Error("Task not found");
  const access = await requireProject(task.project_id, manage);
  return { task, ...access };
}

export type TaskPatch = {
  status?: Status;
  position?: number;
  assignee_id?: number | null;
  sprint_id?: number | null;
  title?: string;
  description?: string | null;
};

// The patch comes straight from the browser: validate every field.
export async function updateTask(taskId: number, patch: TaskPatch) {
  const { task, user, project } = await requireTask(taskId);
  writable(project);
  const sets: string[] = [];
  const args: unknown[] = [];
  const set = (sql: string, value: unknown) => (sets.push(sql), args.push(value));
  const events: [string, unknown, unknown][] = [];

  if (patch.status !== undefined) {
    if (!STATUSES.includes(patch.status)) throw new Error("Bad status");
    set("status = ?", patch.status);
    set("done_at = CASE WHEN ? = 'done' THEN COALESCE(done_at, datetime('now')) END", patch.status);
    if (patch.status !== task.status) events.push(["status", task.status, patch.status]);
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
  if (patch.sprint_id !== undefined) {
    const sprintId = await sprintOf(task.project_id, patch.sprint_id === null ? null : Number(patch.sprint_id));
    set("sprint_id = ?", sprintId);
    if (sprintId !== task.sprint_id) events.push(["sprint", task.sprint_id, sprintId]);
  }
  if (patch.assignee_id !== undefined) {
    const a = patch.assignee_id;
    if (a !== null && !(Number.isInteger(a) && (await isOnProject(task.project_id, a)))) {
      throw new Error("Assignee is not on this project");
    }
    set("assignee_id = ?", a);
    if (a !== task.assignee_id) events.push(["assignee", task.assignee_id, a]);
  }
  if (!sets.length) return;
  await run(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`, ...args, taskId);
  for (const [kind, from, to] of events) await logEvent(taskId, user.id, kind, from, to);
  revalidatePath(`/projects/${task.project_id}`);
}

// Leads and execs set due dates. Once the board is published, the first date is the one
// on-time is measured against, and moving it needs a reason that goes in the card's history.
export async function setDue(taskId: number, wall: string | null, reason: string) {
  const { task, user, project } = await requireTask(taskId, true);
  writable(project);
  const due = wall ? wallToSql(wall) : null;
  if (wall && !due) throw new Error("Bad due date");
  if (due === task.due_at) return;
  const tracked = !!project.published_at && !!task.original_due_at;
  const note = reason.trim().slice(0, 1000);
  if (tracked && !note) throw new Error("Say why the date is changing");
  await run(
    "UPDATE tasks SET due_at = ?, original_due_at = ? WHERE id = ?",
    due,
    tracked ? task.original_due_at : due,
    taskId,
  );
  if (tracked || project.published_at) await logEvent(taskId, user.id, "due", task.due_at, due, note || null);
  revalidatePath(`/projects/${task.project_id}`);
}

export async function deleteTask(taskId: number) {
  const { task, project } = await requireTask(taskId, true);
  writable(project);
  await run("DELETE FROM tasks WHERE id = ?", taskId);
  revalidatePath(`/projects/${task.project_id}`);
}

// --- Comments and history ---

export type Activity =
  | { type: "comment"; id: number; user_id: number | null; name: string | null; email: string | null; body: string; at: string; edited: boolean }
  | { type: "event"; id: number; user_id: number | null; name: string | null; email: string | null; kind: string; from: string | null; to: string | null; note: string | null; at: string };

// A card's comments and changes, oldest first.
export async function cardActivity(taskId: number): Promise<Activity[]> {
  await requireTask(taskId);
  const [comments, events] = await Promise.all([
    all<{ id: number; user_id: number | null; name: string | null; email: string | null; body: string; created_at: string; edited_at: string | null }>(
      `SELECT c.id, c.user_id, u.name, u.email, c.body, c.created_at, c.edited_at
       FROM task_comments c LEFT JOIN users u ON u.id = c.user_id WHERE c.task_id = ?`,
      taskId,
    ),
    all<{ id: number; user_id: number | null; name: string | null; email: string | null; kind: string; from_value: string | null; to_value: string | null; note: string | null; created_at: string }>(
      `SELECT e.id, e.user_id, u.name, u.email, e.kind, e.from_value, e.to_value, e.note, e.created_at
       FROM task_events e LEFT JOIN users u ON u.id = e.user_id WHERE e.task_id = ?`,
      taskId,
    ),
  ]);
  return [
    ...comments.map((c) => ({ type: "comment" as const, id: c.id, user_id: c.user_id, name: c.name, email: c.email, body: c.body, at: c.created_at, edited: !!c.edited_at })),
    ...events.map((e) => ({ type: "event" as const, id: e.id, user_id: e.user_id, name: e.name, email: e.email, kind: e.kind, from: e.from_value, to: e.to_value, note: e.note, at: e.created_at })),
  ].sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id);
}

// Anyone who can see the card can comment. The assignee and the lead hear about it.
export async function addComment(taskId: number, body: string) {
  const { task, user, project } = await requireTask(taskId);
  writable(project);
  const text = body.trim().slice(0, 5000);
  if (!text) throw new Error("Write a comment");
  const comment = (await first<{ id: number }>("INSERT INTO task_comments (task_id, user_id, body) VALUES (?, ?, ?) RETURNING id", taskId, user.id, text))!;
  const to = [...new Set([task.assignee_id, project.lead_id])].filter((id): id is number => !!id && id !== user.id);
  await notify(to, task.project_id, `${user.name} commented on “${task.title}”.`, `/projects/${task.project_id}?card=${taskId}&comment=${comment.id}`);
  revalidatePath(`/projects/${task.project_id}`);
}

async function requireComment(commentId: number) {
  const comment = await first<{ task_id: number; user_id: number | null }>("SELECT task_id, user_id FROM task_comments WHERE id = ?", commentId);
  if (!comment) throw new Error("Comment not found");
  const access = await requireTask(comment.task_id);
  writable(access.project);
  return { comment, ...access };
}

export async function editComment(commentId: number, body: string) {
  const { comment, user, task } = await requireComment(commentId);
  if (comment.user_id !== user.id) throw new Error("Forbidden");
  const text = body.trim().slice(0, 5000);
  if (!text) throw new Error("Write a comment");
  await run("UPDATE task_comments SET body = ?, edited_at = datetime('now') WHERE id = ?", text, commentId);
  revalidatePath(`/projects/${task.project_id}`);
}

// Authors delete their own comments; execs can delete any.
export async function deleteComment(commentId: number) {
  const { comment, user, task, isExec } = await requireComment(commentId);
  if (comment.user_id !== user.id && !isExec) throw new Error("Forbidden");
  await run("DELETE FROM task_comments WHERE id = ?", commentId);
  revalidatePath(`/projects/${task.project_id}`);
}

// --- GitHub ---

const REPO = /^[\w.-]+\/[\w.-]+$/;

// Leads and execs say which repos belong to a project; their PRs then match its cards.
export async function addRepo(projectId: number, form: FormData) {
  await requireProject(projectId, true);
  const repo = text(form, "repo").replace(/^https:\/\/github\.com\//, "").replace(/(\.git|\/)$/, "");
  if (!REPO.test(repo)) throw new Error("Use owner/repo, like quackhacks/site");
  await run("INSERT OR IGNORE INTO project_repos (project_id, repo) VALUES (?, ?)", projectId, repo);
  revalidatePath(`/projects/${projectId}`);
}

export async function removeRepo(projectId: number, repo: string) {
  await requireProject(projectId, true);
  await run("DELETE FROM project_repos WHERE project_id = ? AND repo = ?", projectId, repo);
  revalidatePath(`/projects/${projectId}`);
}

export async function pullRequests(taskId: number) {
  await requireTask(taskId);
  return cardPulls(taskId);
}

// For repos the app can't see (a client that won't install it): paste the PR link on the card.
export async function linkPull(taskId: number, url: string) {
  const { user, project } = await requireTask(taskId);
  writable(project);
  const gh = await first<{ login: string }>("SELECT login FROM github_accounts WHERE user_id = ?", user.id);
  await linkPullByUrl(url, taskId, gh?.login ?? null);
  revalidatePath(`/projects/${project.id}`);
}

export async function unlinkPull(taskId: number, repo: string, number: number) {
  const { task, user, project, canManage } = await requireTask(taskId);
  writable(project);
  if (!canManage && task.assignee_id !== user.id) throw new Error("Forbidden");
  await run("UPDATE gh_pulls SET task_id = NULL WHERE task_id = ? AND repo = ? AND number = ?", taskId, repo, number);
  revalidatePath(`/projects/${project.id}`);
}

export async function unlinkGithub() {
  const user = await getUser();
  await run("DELETE FROM github_accounts WHERE user_id = ?", user.id);
  revalidatePath(`/people/${user.id}`);
}

// --- Reviews ---

// One review per reviewer, teammate and project; saving again replaces it.
export async function saveReview(projectId: number, revieweeId: number, form: FormData) {
  const me = await getUser();
  const slot = (await reviewSlots(me.id)).find((r) => r.project_id === projectId && r.reviewee_id === revieweeId);
  if (!slot) throw new Error("Forbidden");
  const scores = CRITERIA.map(([key]) => Number(form.get(key)));
  if (!scores.every((n) => Number.isInteger(n) && n >= 1 && n <= 5)) throw new Error("Rate every area from 1 to 5");
  await run(
    `INSERT INTO reviews (project_id, reviewer_id, reviewee_id, delivery, communication, quality, teamwork, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (project_id, reviewer_id, reviewee_id) DO UPDATE SET
       delivery = excluded.delivery, communication = excluded.communication, quality = excluded.quality,
       teamwork = excluded.teamwork, note = excluded.note, updated_at = datetime('now')`,
    projectId,
    me.id,
    revieweeId,
    ...scores,
    text(form, "note").slice(0, 3000) || null,
  );
  revalidatePath("/", "layout");
}

// --- Week ---

function refreshWeek() {
  revalidatePath("/week");
  revalidatePath("/exec");
  revalidatePath("/people/[id]", "page");
}

// Anyone's own items, in the space they're looking at.
// An item that counts toward a KPI carries its amount with it: undone or deleted takes it back off
// that week's count; done again adds it to this week. ponytail: a level or percent reading stays as set.
async function ownItem(itemId: number) {
  const user = await getUser();
  const item = await first<{ week: string | null; kpi_id: number | null; kpi_amount: number | null; kind: string | null }>(
    `SELECT i.week, i.kpi_id, i.kpi_amount, k.kind FROM week_items i LEFT JOIN exec_kpis k ON k.id = i.kpi_id
     WHERE i.id = ? AND i.user_id = ? AND i.space_id = ?`,
    itemId,
    user.id,
    user.space,
  );
  return { user, item };
}

async function moveKpi(item: { kpi_id: number | null; kpi_amount: number | null; kind: string | null }, week: string, sign: 1 | -1) {
  if (!item.kpi_id || !item.kpi_amount || (item.kind !== "count" && item.kind !== "dollars")) return;
  await run(
    `INSERT INTO exec_kpi_counts (kpi_id, week, amount) VALUES (?1, ?2, MAX(?3, 0))
     ON CONFLICT (kpi_id, week) DO UPDATE SET amount = MAX(amount + ?3, 0)`,
    item.kpi_id,
    week,
    sign * item.kpi_amount,
  );
}

export async function setItemDone(itemId: number, done: boolean) {
  const { user, item } = await ownItem(itemId);
  if (!item || (item.week !== null) === done) return;
  const week = done ? weekOf() : null;
  await run("UPDATE week_items SET week = ? WHERE id = ? AND user_id = ? AND space_id = ?", week, itemId, user.id, user.space);
  await moveKpi(item, done ? week! : item.week!, done ? 1 : -1);
  refreshWeek();
}

export async function deleteItem(itemId: number) {
  const { user, item } = await ownItem(itemId);
  if (!item) return;
  if (item.week) await moveKpi(item, item.week, -1);
  await run("DELETE FROM week_items WHERE id = ? AND user_id = ? AND space_id = ?", itemId, user.id, user.space);
  refreshWeek();
}

// A PR merged this week becomes a done item. weekPulls re-checks it's theirs, merged, in this
// space and not added yet; the source keeps a double click from adding it twice.
async function addWeekPulls(pick?: { repo: string; number: number }) {
  const user = await getUser();
  const pulls = await weekPulls(user.id, user.space, pick);
  const db = getCloudflareContext().env.DB;
  await Promise.all(pulls.map((p) => insertItems(db, user.space, user.id, [{ body: p.title, done: true }], `pr:${p.repo}#${p.number}`)));
  refreshWeek();
}

export async function addPull(repo: string, number: number) {
  if (typeof repo !== "string" || !Number.isInteger(number)) throw new Error("Bad pull request");
  await addWeekPulls({ repo, number });
}

export async function addPulls() {
  await addWeekPulls();
}

// +1 / -1 on this week's count, never below zero.
export async function bumpKpi(kpiId: number, delta: 1 | -1) {
  const user = await requireExec();
  if (!(await first("SELECT 1 FROM exec_kpis WHERE id = ? AND user_id = ?", kpiId, user.id))) throw new Error("Forbidden");
  await run(
    `INSERT INTO exec_kpi_counts (kpi_id, week, amount) VALUES (?1, ?2, MAX(?3, 0))
     ON CONFLICT (kpi_id, week) DO UPDATE SET amount = MAX(amount + ?3, 0)`,
    kpiId,
    weekOf(),
    delta === 1 ? 1 : -1,
  );
  refreshWeek();
}

// This week's figure: the count or dollars for the week, or the latest reading for level and percent.
export async function setKpi(kpiId: number, form: FormData) {
  const user = await requireExec();
  const kpi = await first<{ kind: KpiKind }>("SELECT kind FROM exec_kpis WHERE id = ? AND user_id = ?", kpiId, user.id);
  if (!kpi) throw new Error("Forbidden");
  const value = Number(form.get("value"));
  if (!Number.isInteger(value) || value < 0 || value > (kpi.kind === "percent" ? 100 : 1_000_000)) throw new Error("Enter a whole number");
  await run(
    "INSERT INTO exec_kpi_counts (kpi_id, week, amount) VALUES (?1, ?2, ?3) ON CONFLICT (kpi_id, week) DO UPDATE SET amount = ?3",
    kpiId,
    weekOf(),
    value,
  );
  refreshWeek();
}

// New KPI (kpiId null) or a rename / new target / new type. Counts stay.
export async function saveKpi(kpiId: number | null, form: FormData) {
  const user = await requireExec();
  const name = text(form, "name").slice(0, 80);
  const target = Number(form.get("target"));
  const kind = text(form, "kind") as KpiKind;
  if (!(kind in KINDS)) throw new Error("Bad KPI type");
  if (!name || !Number.isInteger(target) || target < 1 || target > (kind === "percent" ? 100 : 1_000_000)) throw new Error("Give the KPI a name and a target of 1 or more");
  if (kpiId === null) await run("INSERT INTO exec_kpis (space_id, user_id, name, target, kind) VALUES (?, ?, ?, ?, ?)", user.space, user.id, name, target, kind);
  else await run("UPDATE exec_kpis SET name = ?, target = ?, kind = ? WHERE id = ? AND user_id = ?", name, target, kind, kpiId, user.id);
  refreshWeek();
}

// Adds a seat's starter KPIs the exec doesn't have yet (matched by name).
async function fillSeatKpis(spaceId: number, userId: number, seatName: string) {
  const seat = SEATS[seatName];
  if (!seat) return;
  const have = new Set((await all<{ name: string }>("SELECT name FROM exec_kpis WHERE space_id = ? AND user_id = ?", spaceId, userId)).map((k) => k.name));
  for (const [name, target, kind] of seat.kpis) {
    if (!have.has(name)) await run("INSERT INTO exec_kpis (space_id, user_id, name, target, kind) VALUES (?, ?, ?, ?, ?)", spaceId, userId, name, target, kind);
  }
}

export async function addSeatKpis() {
  const user = await requireExec();
  const row = await first<{ seat: string | null }>("SELECT seat FROM space_members WHERE space_id = ? AND user_id = ?", user.space, user.id);
  if (row?.seat) await fillSeatKpis(user.space, user.id, row.seat);
  refreshWeek();
}

// Any exec can set any exec's seat in this space; "" clears it. Picking a seat fills in its KPIs.
// Execs in roles that aren't seats stay without one and keep their own KPIs.
export async function setSeat(userId: number, seat: string) {
  const me = await requireExec();
  if (seat && !(seat in SEATS)) throw new Error("Bad seat");
  const { meta } = await run("UPDATE space_members SET seat = ? WHERE space_id = ? AND user_id = ? AND role = 'exec'", seat || null, me.space, userId);
  if (seat && meta.changes) await fillSeatKpis(me.space, userId, seat);
  refreshWeek();
}

export async function deleteKpi(kpiId: number) {
  const user = await requireExec();
  await run("DELETE FROM exec_kpis WHERE id = ? AND user_id = ?", kpiId, user.id);
  refreshWeek();
}

// --- Notifications ---

export async function markAllRead() {
  const user = await getUser();
  await run("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL", user.id);
  revalidatePath("/", "layout");
}

export async function setEmails(on: boolean) {
  const user = await getUser();
  await run("UPDATE users SET email_notifications = ? WHERE id = ?", on ? 1 : 0, user.id);
  revalidatePath("/notifications");
}
