import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { rotateJoinCode, setExec } from "@/app/actions";
import { all, COLORS, getUser, joinCode, people, STATS, type Stats } from "@/lib/db";
import { Copy } from "../../icons";
import { Avatar } from "../avatar";
import { CopyButton } from "../copy-button";
import { NewProject } from "../new-project";
import { Progress } from "../progress";

export default async function Exec() {
  const user = await getUser();
  if (!user.is_exec) notFound();

  const host = (await headers()).get("host") ?? "localhost:3000";
  const joinLink = `${host.startsWith("localhost") ? "http" : "https"}://${host}/join?code=${await joinCode()}`;

  const [projects, team, directory] = await Promise.all([
    all<{ id: number; name: string; org: string; archived: number; published_at: string | null; lead: string | null } & Stats>(
      `SELECT p.id, p.name, p.org, p.archived, p.published_at, COALESCE(u.name, u.email) AS lead, ${STATS}
       FROM projects p LEFT JOIN users u ON u.id = p.lead_id LEFT JOIN tasks t ON t.project_id = p.id
       GROUP BY p.id ORDER BY p.archived, p.published_at IS NULL DESC, p.org, p.name`,
    ),
    all<{ id: number; email: string; name: string; is_exec: number; projects: number } & Stats>(
      `SELECT u.id, u.email, u.name, u.is_exec,
         (SELECT COUNT(*) FROM project_members m JOIN projects p ON p.id = m.project_id
          WHERE m.user_id = u.id AND p.archived = 0) AS projects,
         ${STATS}
       FROM users u LEFT JOIN tasks t ON t.assignee_id = u.id
       WHERE u.name IS NOT NULL
       GROUP BY u.id ORDER BY u.name COLLATE NOCASE`,
    ),
    people(),
  ]);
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
        <h1 className="text-2xl font-bold">Exec overview</h1>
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
        <thead><tr><th>Project</th><th>Org</th><th>Lead</th><th>Status</th><th className="w-48">Progress</th><th>Done 7d</th></tr></thead>
        <tbody>
          {projects.map((p) => (
            <tr key={p.id} className={p.archived ? "text-muted" : ""}>
              <td><Link href={`/projects/${p.id}`} className="font-medium text-accent hover:underline">{p.name}</Link></td>
              <td>{p.org}</td>
              <td>{p.lead ?? "None"}</td>
              <td>
                {p.archived ? "Archived" : p.published_at ? (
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
        <thead><tr><th>Person</th><th>Active projects</th><th>Open</th><th>Done</th><th>Done 7d</th><th>Overdue</th><th>Exec</th></tr></thead>
        <tbody>
          {team.map((p) => (
            <tr key={p.id}>
              <td>
                <span className="flex items-center gap-2.5">
                  <Avatar person={p} size={28} />
                  <span>
                    <span className="block font-medium">{p.name}</span>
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
                <form action={setExec.bind(null, p.id, !p.is_exec)}>
                  <button disabled={p.id === user.id} className="btn-secondary btn-sm">{p.is_exec ? "Remove exec" : "Make exec"}</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      </section>

      <section className="flex flex-col gap-3.5">
        <h2 className="text-[15px] font-semibold">Onboarding link</h2>
        <div className="card flex flex-wrap items-center gap-2 p-4">
          <input value={joinLink} readOnly className="min-w-0 flex-1 font-mono text-xs" aria-label="Onboarding link" />
          <CopyButton text={joinLink}><Copy />Copy link</CopyButton>
          <form action={rotateJoinCode}>
            <button className="btn-secondary">Replace link</button>
          </form>
        </div>
      </section>
    </div>
  );
}
