import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getUser, run } from "@/lib/db";
import { githubEnv } from "@/lib/github";

// GitHub sends people back here. Only their id and username are kept, never the token.
export async function GET(req: Request) {
  const user = await getUser();
  const url = new URL(req.url);
  const jar = await cookies();
  const state = jar.get("gh_state")?.value;
  jar.delete({ name: "gh_state", path: "/api/github" });
  const code = url.searchParams.get("code");
  if (!code || !state || url.searchParams.get("state") !== state) return new Response("Link expired, try again", { status: 400 });

  const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } = githubEnv();
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: GITHUB_CLIENT_ID, client_secret: GITHUB_CLIENT_SECRET, code }),
  });
  const { access_token } = (await tokenRes.json()) as { access_token?: string };
  if (!access_token) return new Response("GitHub refused the link", { status: 400 });
  const me = (await (
    await fetch("https://api.github.com/user", { headers: { Authorization: `Bearer ${access_token}`, "User-Agent": "duckboard" } })
  ).json()) as { id: number; login: string };

  // One GitHub account per person: relinking moves it.
  await run("DELETE FROM github_accounts WHERE github_id = ? AND user_id != ?", me.id, user.id);
  await run(
    `INSERT INTO github_accounts (user_id, github_id, login) VALUES (?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET github_id = excluded.github_id, login = excluded.login, linked_at = datetime('now')`,
    user.id,
    me.id,
    me.login,
  );
  redirect(`/people/${user.id}`);
}
