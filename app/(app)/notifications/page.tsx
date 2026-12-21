import Link from "next/link";
import { markAllRead, setEmails } from "@/app/actions";
import { all, emailOn, first, getUser } from "@/lib/db";
import { shortDate } from "../dates";
import { EmptyState } from "../empty-state";

export default async function Notifications() {
  const user = await getUser();
  const items = await all<{ id: number; message: string; project_id: number | null; href: string | null; created_at: string; read_at: string | null }>(
    "SELECT id, message, project_id, href, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100",
    user.id,
  );
  const unread = items.some((n) => !n.read_at);
  const emails = emailOn() && (await first<{ on: number }>("SELECT email_notifications AS \"on\" FROM users WHERE id = ?", user.id))?.on;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-7 md:px-12">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl leading-10 font-bold text-balance">Notifications</h1>
        <div className="flex flex-wrap items-center gap-2">
          {emailOn() && (
            <form action={setEmails.bind(null, !emails)}>
              <button className="btn-ghost">{emails ? "Turn off emails" : "Turn on emails"}</button>
            </form>
          )}
          {unread && (
            <form action={markAllRead}>
              <button className="btn-secondary">Mark all as read</button>
            </form>
          )}
        </div>
      </header>
      {items.length === 0 ? <EmptyState kind="notifications" title="No notifications yet" /> : (
        <ul className="card overflow-hidden">
          {items.map((n) => (
            <li key={n.id} className="border-b border-line last:border-0">
              <Link
                href={n.href ?? (n.project_id ? `/projects/${n.project_id}` : "/notifications")}
                className={`flex items-start gap-3 px-4 py-3.5 hover:bg-bg ${n.read_at ? "text-muted" : "font-medium"}`}
              >
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? "" : "bg-accent"}`} aria-label={n.read_at ? undefined : "Unread"} />
                <span className="flex-1">{n.message}</span>
                <span className="shrink-0 text-xs font-normal text-muted">{shortDate(n.created_at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
