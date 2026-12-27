import { files, getUser, projectAccess, run } from "@/lib/db";
import { canOpenSow } from "@/lib/sow";

// Download the project's SOW: the uploader, the lead and people granted access only. Every open is logged.
export async function GET(_req: Request, ctx: RouteContext<"/projects/[id]/sow">) {
  const user = await getUser();
  const access = await projectAccess(user, Number((await ctx.params).id));
  if (!access?.project.sow_name || !(await canOpenSow(user.id, access.project))) return new Response("Not found", { status: 404 });
  const body = await files().get(`sow/${access.project.id}`, "arrayBuffer");
  if (!body) return new Response("Not found", { status: 404 });
  await run("INSERT INTO sow_opens (project_id, user_id) VALUES (?, ?)", access.project.id, user.id);
  return new Response(body, {
    headers: {
      "Content-Type": access.project.sow_type ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(access.project.sow_name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
