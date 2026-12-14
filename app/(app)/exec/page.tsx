import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { createInvite, deleteInvite, setRole } from "@/app/actions";
import { all, COLORS, getUser, people, type Role, SPACES, spaceName, STATS, type Stats } from "@/lib/db";
import { Copy, X } from "../../icons";
import { Avatar } from "../avatar";
import { CopyButton } from "../copy-button";
import { NewProject } from "../new-project";
import { termLabel } from "../dates";
import { Progress } from "../progress";

export default async function Exec() {
  const user = await getUser();
  if (!user.is_exec) notFound();

  const host = (await headers()).get("host") ?? "localhost:3000";
  const origin = `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
  const mySpaces = SPACES.filter((s) => user.roles[s.id] === "exec");

  const [projects, team, directory, inviteRows] = await Promise.all([
    all<{ id: number; name: string; org: string; archived: number; closed_at: string | null; term: number | null; published_at: string | null; lead: string | null } & Stats>(
      `SELECT p.id, p.name, p.org, p.archived, p.closed_at, p.term, p.published_at, COALESCE(u.name, u.email) AS lead, ${STATS}
       FROM projects p LEFT JOIN users u ON u.id = p.lead_id LEFT JOIN tasks t ON t.project_id = p.id
       WHERE p.space_id = ?
       GROUP BY p.id ORDER BY p.archived, p.term DESC, p.published_at IS NULL DESC, p.org, p.name`,
      user.space,
    ),
    // Only work in this space counts here.
    all<{ id: number; email: string; name: string; role: Role; projects: number } & Stats>(
      `SELECT u.id, u.email, u.name, s.role,
         (SELECT COUNT(*) FROM project_members m JOIN projects p ON p.id = m.project_id
          WHERE m.user_id = u.id AND p.archived = 0 AND p.space_id = ?1) AS projects,
         ${STATS}
       FROM users u JOIN space_members s ON s.user_id = u.id AND s.space_id = ?1
       LEFT JOIN tasks t ON t.assignee_id = u.id AND t.project_id IN (SELECT id FROM projects WHERE space_id = ?1)
       WHERE u.name IS NOT NULL
       GROUP BY u.id ORDER BY u.name COLLATE NOCASE`,
      user.space,
    ),
    people(user.space),
    // Links that touch any space this exec runs.
    all<{ code: string; space_id: number; role: Role }>(
      `SELECT code, space_id, role FROM invites
       WHERE code IN (SELECT code FROM invites WHERE space_id IN (${mySpaces.map(() => "?").join(",")}))
       ORDER BY created_at, space_id`,
      ...mySpaces.map((s) => s.id),
    ),
  ]);
  const invites = Object.values(
    Object.groupBy(inviteRows, (r) => r.code) as Record<string, typeof inviteRows>,
  ).map((rows) => ({ code: rows[0].code, label: rows.map((r) => `${spaceName(r.space_id)} ${r.role}`).join(" · ") }));
  const orgs = [...new Set(projects.map((p) => p.org))].sort();

  const active = projects.filter((p) => !p.archived);
  const sum = (k: keyof Stats) => active.reduce((n, p) => n + p[k], 0);
  const kpis = [
    ["Active projects", active.length],
    ["Drafts", active.filter((p) => !p.published_at).length],
    ["Open cards", sum("total") - sum("done")],
    ["Done last 7 days", sum("done_7d")],
    ["Overdue", sum("overdue")],
  ] as const;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-7 md:px-12">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl leading-10 font-bold text-balance">Exec overview</h1>
        <NewProject people={directory} orgs={orgs} colors={COLORS} />
      </header>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {kpis.map(([label, value]) => (
          <div key={label} className="card flex flex-col-reverse gap-1 p-4">
            <dt className="text-xs font-medium text-muted">{label}</dt>
            <dd className={`text-2xl font-bold tabular-nums ${label === "Overdue" && value ? "text-danger" : ""}`}>{value}</dd>
          </div>
        ))}
      </dl>

      <section className="flex flex-col gap-3.5">
      <h2 className="text-[15px] font-semibold">Projects</h2>
      <div className="card overflow-x-auto">
      <table>
        <thead><tr><th>Project</th><th>Term</th><th>Org</th><th>Lead</th><th>Status</th><th className="w-48">Progress</th><th>Done 7d</th></tr></thead>
        <tbody>
          {projects.map((p) => (
            <tr key={p.id} className={p.archived ? "text-muted" : ""}>
              <td><Link href={`/projects/${p.id}`} className="font-medium text-accent hover:underline">{p.name}</Link></td>
              <td className="whitespace-nowrap">{p.term ? termLabel(p.term) : ""}</td>
              <td>{p.org}</td>
              <td>{p.lead ?? "None"}</td>
              <td>
                {p.closed_at ? "Closed" : p.archived ? "Archived" : p.published_at ? (
                  <span className="rounded-md bg-ok-soft px-2 py-0.5 text-xs font-semibold text-ok">Live</span>
                ) : <span className="badge-draft">Draft</span>}
              </td>
              <td><Progress {...p} /></td>
              <td className="tabular-nums">{p.done_7d}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      </section>

      <section className="flex flex-col gap-3.5">
      <h2 className="text-[15px] font-semibold">People</h2>
      <div className="card overflow-x-auto">
      <table>
        <thead><tr><th>Person</th><th>Active projects</th><th>Open</th><th>Done</th><th>Done 7d</th><th>Overdue</th><th>Role</th></tr></thead>
        <tbody>
          {team.map((p) => (
            <tr key={p.id}>
              <td>
                <span className="flex items-center gap-2.5">
                  <Avatar person={p} size={28} />
                  <span>
                    <Link href={`/people/${p.id}`} className="block font-medium hover:text-accent hover:underline">{p.name}</Link>
                    <span className="block text-xs text-muted">{p.email}</span>
                  </span>
                </span>
              </td>
              <td className="tabular-nums">{p.projects}</td>
              <td className="tabular-nums">{p.total - p.done}</td>
              <td className="tabular-nums">{p.done}</td>
              <td className="tabular-nums">{p.done_7d}</td>
              <td className={`tabular-nums ${p.overdue ? "text-danger font-semibold" : ""}`}>{p.overdue}</td>
              <td>
                {p.id === user.id ? (
                  <span className="text-muted capitalize">{p.role}</span>
                ) : (
                  <span className="flex items-center gap-1">
                    <form action={setRole.bind(null, p.id, p.role === "exec" ? "member" : "exec")}>
                      <button className="btn-secondary btn-sm whitespace-nowrap">{p.role === "exec" ? "Make member" : "Make exec"}</button>
                    </form>
                    <button popoverTarget={`remove-${p.id}`} className="btn-icon h-8 w-8 hover:text-danger" aria-label={`Remove ${p.name} from ${spaceName(user.space)}`}><X /></button>
                    <div id={`remove-${p.id}`} popover="auto" className="modal w-[min(26rem,calc(100vw-2rem))]">
                      <div className="modal-body">
                        <h2 className="text-lg font-bold text-balance">Remove {p.name} from {spaceName(user.space)}?</h2>
                        <p className="text-ink-2">They come off every team here and their open cards become unassigned. Their history stays.</p>
                      </div>
                      <div className="modal-foot">
                        <button popoverTarget={`remove-${p.id}`} popoverTargetAction="hide" className="btn-secondary">Cancel</button>
                        <form action={setRole.bind(null, p.id, null)}><button className="btn-danger">Remove</button></form>
                      </div>
                    </div>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      </section>

      <section className="flex flex-col gap-3.5">
        <h2 className="text-[15px] font-semibold">Invite links</h2>
        <div className="card flex flex-col">
          {invites.map((i) => {
            const link = `${origin}/join?code=${i.code}`;
            return (
              <div key={i.code} className="flex flex-wrap items-center gap-2 border-b border-line p-4">
                <span className="min-w-40 flex-1 font-medium">{i.label}</span>
                <input value={link} readOnly className="min-w-0 flex-[2] font-mono text-xs" aria-label={`Invite link: ${i.label}`} />
                <CopyButton text={link}><Copy />Copy link</CopyButton>
                <form action={deleteInvite.bind(null, i.code)}>
                  <button className="btn-icon hover:text-danger" aria-label={`Delete link: ${i.label}`}><X /></button>
                </form>
              </div>
            );
          })}
          <form action={createInvite} className="flex flex-wrap items-end gap-3.5 p-4">
            {mySpaces.map((s) => (
              <label key={s.id} className="field min-w-44 flex-1">{s.name}
                <select name={`space-${s.id}`} defaultValue={s.id === user.space ? "member" : ""}>
                  <option value="">Not included</option>
                  <option value="member">Member</option>
                  <option value="exec">Exec</option>
                </select>
              </label>
            ))}
            <button className="btn-primary">Create link</button>
          </form>
        </div>
      </section>
    </div>
  );
}
