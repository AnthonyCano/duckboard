import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createRemoteJWKSet, jwtVerify } from "jose";

export type User = { id: number; email: string; name: string; is_exec: number };
export type Person = { id: number; email: string; name: string | null };
export type Project = {
  id: number;
  name: string;
  org: string;
  lead_id: number | null;
  archived: number;
  color: string;
  scope: string | null;
  deliverables: string | null;
  published_at: string | null;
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
  COUNT(CASE WHEN t.status != 'done' AND t.due_date < date('now') THEN 1 END) AS overdue,
  COUNT(CASE WHEN t.done_at >= datetime('now', '-7 days') THEN 1 END) AS done_7d`;
export type Stats = { total: number; done: number; overdue: number; done_7d: number };

export const displayName = (p: { name: string | null; email: string }) => p.name ?? p.email;

// Everyone who has finished onboarding: the directory pickers choose from.
export const people = () =>
  all<Person>("SELECT id, email, name FROM users WHERE name IS NOT NULL ORDER BY name COLLATE NOCASE");

export async function notify(userIds: number[], projectId: number, message: string) {
  if (!userIds.length) return;
  const db = env().DB;
  const insert = db.prepare("INSERT INTO notifications (user_id, project_id, message) VALUES (?, ?, ?)");
  await db.batch(userIds.map((id) => insert.bind(id, projectId, message)));
}

// The secret in the onboarding link. Execs can rotate it from /exec.
export async function joinCode() {
  await run("INSERT OR IGNORE INTO settings (key, value) VALUES ('join_code', ?)", crypto.randomUUID());
  return (await first<{ value: string }>("SELECT value FROM settings WHERE key = 'join_code'"))!.value;
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

// Cloudflare Access sits in front of the app and signs every request with a JWT.
// Verify it: the plain email header alone could be spoofed by anyone reaching the worker directly.
export async function accessEmail(): Promise<string> {
  const token = (await headers()).get("cf-access-jwt-assertion"); // first: marks the route dynamic so nothing prerenders
  const { ACCESS_TEAM, ACCESS_AUD, DEV_USER_EMAIL } = env();
  if (process.env.NODE_ENV === "development" && DEV_USER_EMAIL) return DEV_USER_EMAIL.toLowerCase();
  if (!ACCESS_TEAM || !ACCESS_AUD) throw new Error("ACCESS_TEAM and ACCESS_AUD must be set");
  if (!token) throw new Error("Not signed in through Cloudflare Access");
  const issuer = `https://${ACCESS_TEAM}.cloudflareaccess.com`;
  jwks ??= createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
  const { payload } = await jwtVerify(token, jwks, { issuer, audience: ACCESS_AUD });
  if (typeof payload.email !== "string") throw new Error("Access token has no email");
  return payload.email.toLowerCase();
}

// The signed-in, onboarded user. Anyone who hasn't onboarded is sent to /join,
// so every page and action that calls this is closed to outsiders.
export const getUser = cache(async (): Promise<User> => {
  const user = await first<User & { name: string | null }>(
    "SELECT id, email, name, is_exec FROM users WHERE email = ?",
    await accessEmail(),
  );
  if (!user?.name) redirect("/join");
  return user as User;
});

// Exec: everything. Lead: their projects, drafts and archived included.
// Member: only published, active projects they're on.
export async function projectAccess(user: User, projectId: number) {
  const project = await first<Project>("SELECT * FROM projects WHERE id = ?", projectId);
  if (!project) return null;
  const isLead = project.lead_id === user.id;
  const isMember = !!(await first(
    "SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?",
    projectId,
    user.id,
  ));
  if (!(user.is_exec || isLead || (isMember && project.published_at && !project.archived))) return null;
  return { project, canManage: !!user.is_exec || isLead };
}

export async function requireProject(projectId: number, manage = false) {
  const user = await getUser();
  const access = await projectAccess(user, projectId);
  if (!access || (manage && !access.canManage)) throw new Error("Forbidden");
  return { user, ...access };
}
