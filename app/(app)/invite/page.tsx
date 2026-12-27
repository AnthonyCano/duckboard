import { notFound } from "next/navigation";
import { removePending } from "@/app/actions";
import { all, getUser, type Role, SPACES, spaceName } from "@/lib/db";
import { X } from "../../icons";
import { AddPeople } from "./add-people";

// Execs add people by email. Added people sign in at the site with that email and enter their name;
// until then they're listed here and can be taken back.
export default async function Invite() {
  const user = await getUser();
  if (!user.is_exec) notFound();
  const mySpaces = SPACES.filter((s) => user.roles[s.id] === "exec");

  const rows = await all<{ id: number; email: string; space_id: number; role: Role }>(
    `SELECT u.id, u.email, m.space_id, m.role FROM users u JOIN space_members m ON m.user_id = u.id
     WHERE u.name IS NULL AND m.space_id IN (${mySpaces.map(() => "?").join(",")})
     ORDER BY u.id DESC, m.space_id`,
    ...mySpaces.map((s) => s.id),
  );
  const pending = Object.values(Object.groupBy(rows, (r) => r.id) as Record<string, typeof rows>).map((r) => ({
    id: r[0].id,
    email: r[0].email,
    label: r.map((x) => `${spaceName(x.space_id)} ${x.role}`).join(" · "),
  }));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-7 md:px-12">
      <h1 className="text-2xl leading-10 font-bold text-balance">Invite people</h1>
      <AddPeople spaces={mySpaces} current={user.space} />

      <section className="flex flex-col gap-3.5">
        <h2 className="text-[15px] font-semibold">Not signed in yet <span className="font-normal text-muted tabular-nums">{pending.length}</span></h2>
        {pending.length ? (
          <ul className="card">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3 last:border-b-0">
                <span className="min-w-0 flex-1 truncate font-medium">{p.email}</span>
                <span className="text-[13px] text-muted">{p.label}</span>
                <form action={removePending.bind(null, p.id)}>
                  <button className="btn-icon hover:text-danger" aria-label={`Remove ${p.email}`}><X /></button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">Everyone added has signed in</p>
        )}
      </section>
    </div>
  );
}
