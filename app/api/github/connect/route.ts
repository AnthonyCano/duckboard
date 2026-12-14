import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/db";
import { githubEnv } from "@/lib/github";

// Start linking: send the signed-in person to GitHub with a one-time state.
export async function GET() {
  await getUser();
  const id = githubEnv().GITHUB_CLIENT_ID;
  if (!id) return new Response("GitHub is not set up", { status: 404 });
  const state = crypto.randomUUID();
  (await cookies()).set("gh_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/github" });
  redirect(`https://github.com/login/oauth/authorize?client_id=${id}&state=${state}`);
}
