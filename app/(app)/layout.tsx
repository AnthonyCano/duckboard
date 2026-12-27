import { setSpace } from "@/app/actions";
import { all, first, getUser, SPACES } from "@/lib/db";
import { REVIEW_SPACE, reviewSlots } from "@/lib/reviews";
import { Bell, Calendar, Chart, CheckSquare, Grid, Logo, Person, PersonPlus, Star, Users } from "../icons";
import { Avatar } from "./avatar";
import { NavLink } from "./nav-link";
import { NavShell } from "./nav-shell";

// Everything in (app) requires an onboarded user; getUser() sends everyone else to /join.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  const [onTeam, unread, boards, slots] = await Promise.all([
    // On a live team right now, as lead or member: Team progress shows its record.
    first(
      "SELECT 1 FROM project_members m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? AND p.space_id = ? AND p.archived = 0 AND p.closed_at IS NULL AND p.published_at IS NOT NULL",
      user.id,
      user.space,
    ),
    first<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL", user.id),
    all<{ id: number; name: string; color: string }>(
      `SELECT id, name, color FROM projects
       WHERE archived = 0 AND space_id = ?3 AND (?2 OR lead_id = ?1 OR id IN (SELECT project_id FROM project_members WHERE user_id = ?1))
       ORDER BY name COLLATE NOCASE`,
      user.id,
      user.is_exec,
      user.space,
    ),
    user.space === REVIEW_SPACE ? reviewSlots(user.id) : [],
  ]);
  const toReview = slots.filter((s) => s.delivery === null).length;
  const spaces = SPACES.filter((s) => user.roles[s.id]);

  return (
    <div className="flex flex-1 flex-col md:flex-row md:has-[[data-board]]:w-max md:has-[[data-board]]:min-w-full">
      <a href="#main" className="sr-only z-50 rounded-lg bg-accent px-4 py-2 font-semibold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <NavShell brand={
        <span className="flex items-center gap-2.5 px-1.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-white"><Logo size={18} /></span>
          <span className="text-[15px] font-bold">duckboard</span>
        </span>
      }>

        {spaces.length > 1 && (
          <div role="group" aria-label="Space" className="grid grid-cols-2 gap-1 rounded-lg bg-list p-1">
            {spaces.map((s) => (
              <form key={s.id} action={setSpace.bind(null, s.id)} className="contents">
                <button
                  aria-pressed={s.id === user.space}
                  className={`h-8 truncate rounded-md px-2 text-[13px] transition-[background-color,color,box-shadow] duration-150 ${s.id === user.space ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
                >
                  {s.name}
                </button>
              </form>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-0.5">
          <NavLink href="/" icon={<Grid />}>Boards</NavLink>
          <NavLink href="/cards" icon={<CheckSquare />}>Your cards</NavLink>
          <NavLink href={`/people/${user.id}`} icon={<Person />}>Profile</NavLink>
          {!!onTeam && <NavLink href="/team" icon={<Users />}>Team progress</NavLink>}
          {slots.length > 0 && <NavLink href="/reviews" icon={<Star />} count={toReview}>Reviews</NavLink>}
          <NavLink href="/week" icon={<Calendar />}>Weekly log</NavLink>
          {!!user.is_exec && <NavLink href="/exec" icon={<Chart />}>Exec overview</NavLink>}
          {!!user.is_exec && <NavLink href="/invite" icon={<PersonPlus />}>Invite people</NavLink>}
          <NavLink href="/notifications" icon={<Bell />} count={unread?.n}>Notifications</NavLink>
        </div>

        {boards.length > 0 && (
          <div className="flex flex-col gap-0.5">
            <div className="px-2.5 pb-1.5 text-xs font-medium text-muted">Your boards</div>
            {boards.map((b) => (
              <NavLink key={b.id} href={`/projects/${b.id}`} icon={<span className="h-3.5 w-3.5 rounded" style={{ background: b.color }} />} compact>
                {b.name}
              </NavLink>
            ))}
          </div>
        )}

        <div className="mt-auto flex items-center gap-2.5 border-t border-line px-2.5 pt-3.5">
          <Avatar person={user} size={32} />
          <div className="min-w-0">
            <div className="truncate font-semibold">{user.name}</div>
            <div className="truncate text-xs text-muted">{user.is_exec ? "Exec" : "Member"}</div>
          </div>
        </div>
      </NavShell>
      <main id="main" className="flex min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}
