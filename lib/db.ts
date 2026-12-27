import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createRemoteJWKSet, jwtVerify } from "jose";

export type Role = "member" | "exec";
export type Space = { id: number; name: string };
// is_exec is for the current space; roles holds every space the user is in.
export type User = { id: number; email: string; name: string; space: number; is_exec: number; roles: Record<number, Role> };
export type Person = { id: number; email: string; name: string | null; role?: Role };
export type Project = {
  id: number;
  name: string;
  org: string;
  lead_id: number | null;
  sow_owner: number | null;
  archived: number;
  color: string;
  scope: string | null;
  deliverables: string | null;
  published_at: string | null;
  space_id: number;
  term: number | null;
  closed_at: string | null;
  previous_id: number | null;
  sow_name: string | null;
  sow_size: number | null;
  sow_type: string | null;
};
export type Sprint = { id: number; name: string; start_date: string | null; end_date: string | null };
export type Status = "todo" | "doing" | "review" | "done";
export const STATUSES: Status[] = ["todo", "doing", "review", "done"];
export const COLORS = ["#2554d9", "#1f7a55", "#7a4bc9", "#c2410c", "#0e7490", "#44546f"];

const env = () => getCloudflareContext().env;
export const files = () => env().FILES;

export async function all<T>(sql: string, ...args: unknown[]) {
  return (await env().DB.prepare(sql).bind(...args).all<T>()).results;
}
export async function first<T>(sql: string, ...args: unknown[]) {
  return env().DB.prepare(sql).bind(...args).first<T>();
}
export async function run(sql: string, ...args: unknown[]) {
  return env().DB.prepare(sql).bind(...args).run();
}

// Task counters; use with `LEFT JOIN tasks t`.
export const STATS = `COUNT(t.id) AS total,
  COUNT(CASE WHEN t.status = 'done' THEN 1 END) AS done,
  COUNT(CASE WHEN t.status != 'done' AND t.due_at < datetime('now') THEN 1 END) AS overdue,
  COUNT(CASE WHEN t.done_at >= datetime('now', '-7 days') THEN 1 END) AS done_7d`;
export type Stats = { total: number; done: number; overdue: number; done_7d: number };

export const displayName = (p: { name: string | null; email: string }) => p.name ?? p.email;

export const SPACES: Space[] = [{ id: 1, name: "AI Tech Team" }, { id: 2, name: "QuackHacks" }];
export const spaceName = (id: number) => SPACES.find((s) => s.id === id)?.name ?? "";

// Everyone onboarded in a space: the directory pickers choose from.
export const people = (spaceId: number) =>
  all<Person>(
    `SELECT u.id, u.email, u.name, s.role FROM users u JOIN space_members s ON s.user_id = u.id
     WHERE s.space_id = ? AND u.name IS NOT NULL ORDER BY u.name COLLATE NOCASE`,
    spaceId,
  );

export const emailOn = () => !!(env().RESEND_API_KEY && env().EMAIL_FROM);

// In-app notification, plus an email to everyone who hasn't turned emails off.
export async function notify(userIds: number[], projectId: number, message: string, href: string | null = null) {
  if (!userIds.length) return;
  const { DB: db, RESEND_API_KEY, EMAIL_FROM } = env();
  const insert = db.prepare("INSERT INTO notifications (user_id, project_id, message, href) VALUES (?, ?, ?, ?)");
  await db.batch(userIds.map((id) => insert.bind(id, projectId, message, href)));

  if (!emailOn()) return;
  const to = await all<{ email: string }>(
    `SELECT email FROM users WHERE email_notifications = 1 AND id IN (${userIds.map(() => "?").join(",")})`,
    ...userIds,
  );
  if (!to.length) return;
  const host = (await headers()).get("host") ?? "";
  const origin = `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
  const link = `${origin}${href ?? `/projects/${projectId}`}`;
  // One email per person (nobody sees the others' addresses), sent after the response so actions stay fast.
  // ponytail: no retry; a failed email still leaves the in-app notification. Resend's batch caps at 100.
  after(() =>
    fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(to.map(({ email }) => ({ from: EMAIL_FROM, to: [email], subject: message.slice(0, 150), text: `${message}\n\n${link}\n\nTurn these emails off on Notifications: ${origin}/notifications` }))),
    })
      .then(async (r) => r.ok || console.error("Resend", r.status, await r.text()))
      .catch((e) => console.error("Resend", e)),
  );
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

// Cloudflare Access sits in front of the app and signs every request with a JWT.
// Verify it: the plain email header alone could be spoofed by anyone reaching the worker directly.
export async function accessEmail(): Promise<string> {
  const token = (await headers()).get("cf-access-jwt-assertion"); // first: marks the route dynamic so nothing prerenders
  const { ACCESS_TEAM, ACCESS_AUD, DEV_USER_EMAIL } = env();
  // Local dev only: sign in as DEV_USER_EMAIL, or as anyone via a dev_as cookie to try other roles.
  if (process.env.NODE_ENV === "development" && DEV_USER_EMAIL) {
    return ((await cookies()).get("dev_as")?.value || DEV_USER_EMAIL).toLowerCase();
  }
  if (!ACCESS_TEAM || !ACCESS_AUD) throw new Error("ACCESS_TEAM and ACCESS_AUD must be set");
  if (!token) throw new Error("Not signed in through Cloudflare Access");
  const issuer = `https://${ACCESS_TEAM}.cloudflareaccess.com`;
  jwks ??= createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
  const { payload } = await jwtVerify(token, jwks, { issuer, audience: ACCESS_AUD });
  if (typeof payload.email !== "string") throw new Error("Access token has no email");
  return payload.email.toLowerCase();
}

export const SPACE_COOKIE = "space";

export async function rolesOf(userId: number) {
  const rows = await all<{ space_id: number; role: Role }>("SELECT space_id, role FROM space_members WHERE user_id = ?", userId);
  return Object.fromEntries(rows.map((r) => [r.space_id, r.role])) as Record<number, Role>;
}

// The signed-in, onboarded user, in the space they last picked. Anyone who hasn't
// onboarded, or isn't in any space, is sent to /join, so every page and action that
// calls this is closed to outsiders.
export const getUser = cache(async (): Promise<User> => {
  const user = await first<{ id: number; email: string; name: string | null }>(
    "SELECT id, email, name FROM users WHERE email = ?",
    await accessEmail(),
  );
  if (!user?.name) redirect("/join");
  const roles = await rolesOf(user.id);
  const mine = SPACES.filter((s) => roles[s.id]).map((s) => s.id);
  if (!mine.length) redirect("/join");
  const picked = Number((await cookies()).get(SPACE_COOKIE)?.value);
  const space = mine.includes(picked) ? picked : mine[0];
  return { ...user, name: user.name, space, roles, is_exec: roles[space] === "exec" ? 1 : 0 };
});

// Exec of the board's space: everything there. Lead: their projects, drafts and archived included.
// Member: active projects they're on, drafts they were invited to included.
export async function projectAccess(user: User, projectId: number) {
  const project = await first<Project>("SELECT * FROM projects WHERE id = ?", projectId);
  if (!project) return null;
  const isLead = project.lead_id === user.id;
  const isMember = !!(await first(
    "SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?",
    projectId,
    user.id,
  ));
  const isExec = user.roles[project.space_id] === "exec";
  // Closed boards stay readable for their team: that's their history.
  if (!(isExec || isLead || (isMember && (!project.archived || project.closed_at)))) return null;
  return { project, isExec, canManage: isExec || isLead };
}

export async function requireProject(projectId: number, manage = false) {
  const user = await getUser();
  const access = await projectAccess(user, projectId);
  if (!access || (manage && !access.canManage)) throw new Error("Forbidden");
  return { user, ...access };
}
