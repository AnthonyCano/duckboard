import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { createInvite, deleteInvite } from "@/app/actions";
import { all, getUser, type Role, SPACES, spaceName } from "@/lib/db";
import { Copy, X } from "../../icons";
import { CopyButton } from "../copy-button";

// Execs make join links here. A link is reusable until deleted; Access already limits who can sign in.
export default async function Invite() {
  const user = await getUser();
  if (!user.is_exec) notFound();

  const host = (await headers()).get("host") ?? "localhost:3000";
  const origin = `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
  const mySpaces = SPACES.filter((s) => user.roles[s.id] === "exec");

  // Links that touch any space this exec runs.
  const rows = await all<{ code: string; space_id: number; role: Role }>(
    `SELECT code, space_id, role FROM invites
     WHERE code IN (SELECT code FROM invites WHERE space_id IN (${mySpaces.map(() => "?").join(",")}))
     ORDER BY created_at DESC, space_id`,
    ...mySpaces.map((s) => s.id),
  );
  const invites = Object.values(Object.groupBy(rows, (r) => r.code) as Record<string, typeof rows>).map((r) => ({
    code: r[0].code,
    label: r.map((x) => `${spaceName(x.space_id)} ${x.role}`).join(" · "),
  }));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-7 md:px-12">
      <h1 className="text-2xl leading-10 font-bold text-balance">Invite people</h1>

      <form action={createInvite} className="card flex flex-wrap items-end gap-3.5 p-4">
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

      <section className="flex flex-col gap-3.5">
        <h2 className="text-[15px] font-semibold">Links <span className="font-normal text-muted tabular-nums">{invites.length}</span></h2>
        {invites.length ? (
          <div className="card flex flex-col">
            {invites.map((i) => {
              const link = `${origin}/join?code=${i.code}`;
              return (
                <div key={i.code} className="flex flex-wrap items-center gap-2 border-b border-line p-4 last:border-b-0">
                  <span className="min-w-40 flex-1 font-medium">{i.label}</span>
                  <input value={link} readOnly className="hidden min-w-0 flex-[2] font-mono text-xs sm:block" aria-label={`Invite link: ${i.label}`} />
                  <CopyButton text={link}><Copy />Copy link</CopyButton>
                  <form action={deleteInvite.bind(null, i.code)}>
                    <button className="btn-icon hover:text-danger" aria-label={`Delete link: ${i.label}`}><X /></button>
                  </form>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-muted">No links yet</p>
        )}
      </section>
    </div>
  );
}
