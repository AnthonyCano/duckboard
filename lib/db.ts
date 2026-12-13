import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createRemoteJWKSet, jwtVerify } from "jose";

export type User = { id: number; email: string; is_exec: number };
export type Project = { id: number; name: string; org: string; lead_id: number | null; archived: number };
export type Status = "todo" | "doing" | "review" | "done";
export const STATUSES: Status[] = ["todo", "doing", "review", "done"];

const env = () => getCloudflareContext().env;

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

export const shortName = (email: string) => email.split("@")[0];

export async function upsertUser(email: string) {
  return (await first<User>(
    "INSERT INTO users (email) VALUES (?) ON CONFLICT (email) DO UPDATE SET email = email RETURNING id, email, is_exec",
    email.trim().toLowerCase(),
  ))!;
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

// Cloudflare Access sits in front of the app and signs every request with a JWT.
// Verify it: the plain email header alone could be spoofed by anyone reaching the worker directly.
async function accessEmail(): Promise<string> {
  const token = (await headers()).get("cf-access-jwt-assertion"); // first: marks the route dynamic so nothing prerenders
  const { ACCESS_TEAM, ACCESS_AUD, DEV_USER_EMAIL } = env();
  if (process.env.NODE_ENV === "development" && DEV_USER_EMAIL) return DEV_USER_EMAIL;
  if (!ACCESS_TEAM || !ACCESS_AUD) throw new Error("ACCESS_TEAM and ACCESS_AUD must be set");
  if (!token) throw new Error("Not signed in through Cloudflare Access");
  const issuer = `https://${ACCESS_TEAM}.cloudflareaccess.com`;
  jwks ??= createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
  const { payload } = await jwtVerify(token, jwks, { issuer, audience: ACCESS_AUD });
  if (typeof payload.email !== "string") throw new Error("Access token has no email");
  return payload.email;
}

export const getUser = cache(async () => upsertUser(await accessEmail()));

// Exec: everything. Lead: their projects, archived included. Member: only active projects.
export async function projectAccess(user: User, projectId: number) {
  const project = await first<Project>("SELECT * FROM projects WHERE id = ?", projectId);
  if (!project) return null;
  const isLead = project.lead_id === user.id;
  const isMember = !!(await first(
    "SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?",
    projectId,
    user.id,
  ));
  if (!(user.is_exec || isLead || (isMember && !project.archived))) return null;
  return { project, canManage: !!user.is_exec || isLead };
}

export async function requireProject(projectId: number, manage = false) {
  const user = await getUser();
  const access = await projectAccess(user, projectId);
  if (!access || (manage && !access.canManage)) throw new Error("Forbidden");
  return { user, ...access };
}
