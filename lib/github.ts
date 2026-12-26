import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { wallToSql, weekOf } from "../app/(app)/dates";
import { all, first, run } from "./db";

export const githubEnv = () => getCloudflareContext().env;
export const githubOn = () => !!githubEnv().GITHUB_CLIENT_ID;
const UA = { "User-Agent": "duckboard", Accept: "application/vnd.github+json" };

// Cards are named DB-<id> in branches and PR titles: "db-12-login-page", "[DB-12] Login page".
export const cardRef = (id: number) => `DB-${id}`;
const REF = /\bdb-(\d+)\b/i;

const sqlTime = (iso: string) => new Date(iso).toISOString().slice(0, 19).replace("T", " ");

// GitHub signs each delivery with the webhook secret. subtle.verify compares in constant time.
export async function verifySignature(secret: string, body: string, header: string | null) {
  if (!header?.startsWith("sha256=")) return false;
  const hex = header.slice(7);
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
  const sig = new Uint8Array(hex.match(/../g)!.map((b) => parseInt(b, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, sig, new TextEncoder().encode(body));
}

// The card a PR names, if that card's project has this repo linked.
async function cardFor(repo: string, ...texts: (string | null | undefined)[]) {
  for (const t of texts) {
    const m = t?.match(REF);
    if (!m) continue;
    const task = await first<{ id: number }>(
      "SELECT t.id FROM tasks t JOIN project_repos r ON r.project_id = t.project_id WHERE t.id = ? AND r.repo = ?",
      Number(m[1]),
      repo,
    );
    if (task) return task.id;
  }
  return null;
}

type Pull = {
  number: number; title: string; html_url: string; state: string; merged_at: string | null; created_at: string;
  user?: { login: string }; head?: { ref: string };
};

export async function savePull(repo: string, pr: Pull, taskId?: number | null) {
  const task = taskId ?? (await cardFor(repo, pr.head?.ref, pr.title));
  await run(
    `INSERT INTO gh_pulls (repo, number, login, title, branch, url, state, merged_at, created_at, task_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (repo, number) DO UPDATE SET title = excluded.title, branch = excluded.branch, state = excluded.state,
       merged_at = excluded.merged_at, task_id = COALESCE(excluded.task_id, gh_pulls.task_id)`,
    repo,
    pr.number,
    pr.user?.login ?? null,
    pr.title.slice(0, 500),
    pr.head?.ref ?? null,
    pr.html_url,
    pr.state,
    pr.merged_at ? sqlTime(pr.merged_at) : null,
    sqlTime(pr.created_at),
    task,
  );
}

// One webhook delivery. Only push, pull_request and pull_request_review matter.
export async function handleEvent(event: string | null, payload: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const repo: string | undefined = payload.repository?.full_name;
  if (!repo) return;
  if (event === "push") {
    for (const c of payload.commits ?? []) {
      await run(
        "INSERT OR IGNORE INTO gh_commits (repo, sha, login, message, url, committed_at) VALUES (?, ?, ?, ?, ?, ?)",
        repo,
        c.id,
        c.author?.username ?? null,
        String(c.message ?? "").slice(0, 500),
        c.url ?? null,
        sqlTime(c.timestamp),
      );
    }
  } else if (event === "pull_request" && payload.pull_request) {
    await savePull(repo, payload.pull_request);
  } else if (event === "pull_request_review" && payload.review && payload.action === "submitted") {
    await run(
      "INSERT OR REPLACE INTO gh_reviews (id, repo, number, login, state, submitted_at) VALUES (?, ?, ?, ?, ?, ?)",
      payload.review.id,
      repo,
      payload.pull_request.number,
      payload.review.user?.login ?? null,
      payload.review.state,
      sqlTime(payload.review.submitted_at),
    );
  }
}

// A PR pasted onto a card, for repos the app isn't installed on. Public PRs are read from
// GitHub; private ones keep just the link, credited to whoever pasted it.
export async function linkPullByUrl(url: string, taskId: number, fallbackLogin: string | null) {
  const m = url.trim().match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)\/?(?:[?#].*)?$/);
  if (!m) throw new Error("Paste a link like https://github.com/owner/repo/pull/12");
  const [, repo, n] = m;
  const res = await fetch(`https://api.github.com/repos/${repo}/pulls/${n}`, { headers: UA });
  if (res.ok) return savePull(repo, (await res.json()) as Pull, taskId);
  await savePull(
    repo,
    { number: Number(n), title: "Pull request", html_url: `https://github.com/${repo}/pull/${n}`, state: "open", merged_at: null, created_at: new Date().toISOString(), user: fallbackLogin ? { login: fallbackLogin } : undefined },
    taskId,
  );
}

export const cardPulls = (taskId: number) =>
  all<{ repo: string; number: number; title: string; url: string; state: string; merged_at: string | null; login: string | null }>(
    "SELECT repo, number, title, url, state, merged_at, login FROM gh_pulls WHERE task_id = ? ORDER BY created_at DESC",
    taskId,
  );

export type WeekPull = { repo: string; number: number; title: string; url: string };

// PRs someone merged since this week's Monday (Pacific) in their space's repos that aren't on
// their week yet. pick narrows it to one PR, so an action can re-check what it's adding.
// ponytail: a PR item deleted from the week has no row left, so it's suggested again this week.
export const weekPulls = (userId: number, spaceId: number, pick?: { repo: string; number: number }) =>
  all<WeekPull>(
    `SELECT p.repo, p.number, p.title, p.url FROM gh_pulls p
     JOIN github_accounts a ON a.login = p.login AND a.user_id = ?1
     WHERE p.merged_at >= ?3
       AND p.repo IN (SELECT r.repo FROM project_repos r JOIN projects j ON j.id = r.project_id WHERE j.space_id = ?2)
       AND NOT EXISTS (SELECT 1 FROM week_items i WHERE i.space_id = ?2 AND i.user_id = ?1 AND i.source = 'pr:' || p.repo || '#' || p.number)
       ${pick ? "AND p.repo = ?4 AND p.number = ?5" : ""}
     ORDER BY p.merged_at, p.number`,
    userId,
    spaceId,
    wallToSql(`${weekOf()}T00:00`),
    ...(pick ? [pick.repo, pick.number] : []),
  );

export type GithubStats = { prs: number; merged: number; reviews: number; commits: number; active_days: number };

// Someone's GitHub activity in the repos linked to a set of projects.
// Commits only count when GitHub matched the commit email to their account.
export async function githubStats(login: string, projectIds: number[]): Promise<GithubStats> {
  const none = { prs: 0, merged: 0, reviews: 0, commits: 0, active_days: 0 };
  if (!projectIds.length) return none;
  const ids = projectIds.map((_, i) => `?${i + 2}`).join(","); // numbered: the list repeats below
  const repos = `(SELECT repo FROM project_repos WHERE project_id IN (${ids}))`;
  // Pasted PRs count too: they live on the project's cards even when the repo isn't linked.
  const pulls = `(repo IN ${repos} OR task_id IN (SELECT id FROM tasks WHERE project_id IN (${ids})))`;
  const row = await first<GithubStats>(
    `SELECT
       (SELECT COUNT(*) FROM gh_pulls WHERE login = ?1 AND ${pulls}) AS prs,
       (SELECT COUNT(*) FROM gh_pulls WHERE login = ?1 AND merged_at IS NOT NULL AND ${pulls}) AS merged,
       (SELECT COUNT(*) FROM gh_reviews WHERE login = ?1 AND repo IN ${repos}) AS reviews,
       (SELECT COUNT(*) FROM gh_commits WHERE login = ?1 AND repo IN ${repos}) AS commits,
       (SELECT COUNT(DISTINCT d) FROM (
          SELECT date(committed_at) AS d FROM gh_commits WHERE login = ?1 AND repo IN ${repos}
          UNION SELECT date(created_at) FROM gh_pulls WHERE login = ?1 AND ${pulls}
          UNION SELECT date(submitted_at) FROM gh_reviews WHERE login = ?1 AND repo IN ${repos})) AS active_days`,
    login,
    ...projectIds,
  );
  return row ?? none;
}
