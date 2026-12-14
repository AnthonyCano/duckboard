import { redirect } from "next/navigation";
import { join } from "@/app/actions";
import { accessEmail, all, first, rolesOf, spaceName, type Role } from "@/lib/db";
import { Logo } from "../icons";

const ROLE = { member: "member", exec: "exec" } as const;

// Onboarding: people arrive here from an invite link an exec shares. Outside (app), so no nav or login gate loop.
export default async function Join({ searchParams }: PageProps<"/join">) {
  const email = await accessEmail();
  const code = String((await searchParams).code ?? "");
  const [user, invite] = await Promise.all([
    first<{ id: number; name: string | null }>("SELECT id, name FROM users WHERE email = ?", email),
    all<{ space_id: number; role: Role }>("SELECT space_id, role FROM invites WHERE code = ? ORDER BY space_id", code),
  ]);
  const roles = user ? await rolesOf(user.id) : {};
  // Only what the link would add or upgrade; an exec opening a member link gains nothing.
  const adds = invite.filter((i) => !roles[i.space_id] || (roles[i.space_id] === "member" && i.role === "exec"));
  const onboarded = !!user?.name && Object.keys(roles).length > 0;
  if (onboarded && !adds.length) redirect("/");
  const allowed = invite.length > 0 || (!!user && !onboarded);

  return (
    <div className="grid flex-1 place-items-center p-4">
      <div className="card flex w-full max-w-sm flex-col gap-6 p-7 shadow-sm">
        <div className="flex items-center gap-2.5 text-[15px] font-bold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-white"><Logo size={18} /></span>
          duckboard
        </div>
        {allowed ? (
          <form action={join} className="flex flex-col gap-4">
            <h1 className="text-xl font-bold text-balance">
              {adds.length ? `Join ${adds.map((a) => spaceName(a.space_id)).join(" and ")}` : "Join the team"}
            </h1>
            {adds.length > 0 && (
              <ul className="flex flex-col gap-1.5">
                {adds.map((a) => (
                  <li key={a.space_id} className="flex items-center justify-between gap-3 rounded-lg bg-bg px-3 py-2.5">
                    <span className="font-medium">{spaceName(a.space_id)}</span>
                    <span className="text-muted capitalize">{ROLE[a.role]}</span>
                  </li>
                ))}
              </ul>
            )}
            <input type="hidden" name="code" value={code} />
            {!user?.name && (
              <>
                <label className="field">Email<input value={email} readOnly className="bg-bg text-muted" /></label>
                <label className="field">Full name<input name="name" required autoFocus maxLength={100} autoComplete="name" /></label>
              </>
            )}
            <button className="btn-primary w-full">Join</button>
          </form>
        ) : (
          <>
            <h1 className="text-xl font-bold">You&apos;re not on the team yet</h1>
            <p className="text-muted">Signed in as {email}. Ask an exec for an invite link.</p>
          </>
        )}
      </div>
    </div>
  );
}
