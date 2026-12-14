import { files, getUser, projectAccess } from "@/lib/db";

// Download the project's SOW. Same visibility as the board itself.
export async function GET(_req: Request, ctx: RouteContext<"/projects/[id]/sow">) {
  const access = await projectAccess(await getUser(), Number((await ctx.params).id));
  if (!access?.project.sow_name) return new Response("Not found", { status: 404 });
  const body = await files().get(`sow/${access.project.id}`, "arrayBuffer");
  if (!body) return new Response("Not found", { status: 404 });
  return new Response(body, {
    headers: {
      "Content-Type": access.project.sow_type ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(access.project.sow_name)}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
