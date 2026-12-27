import { redirect } from "next/navigation";
import { first, getUser, run } from "@/lib/db";

// Opening a notification marks it read, then goes where it points.
export async function GET(_req: Request, ctx: RouteContext<"/notifications/[id]">) {
  const user = await getUser();
  const id = Number((await ctx.params).id);
  const n = await first<{ href: string | null; project_id: number | null }>(
    "SELECT href, project_id FROM notifications WHERE id = ? AND user_id = ?",
    id,
    user.id,
  );
  if (!n) redirect("/notifications");
  await run("UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ? AND read_at IS NULL", id, user.id);
  redirect(n.href ?? (n.project_id ? `/projects/${n.project_id}` : "/notifications"));
}
