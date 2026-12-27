import { redirect } from "next/navigation";
import { join } from "@/app/actions";
import { accessEmail, first, rolesOf, spaceName } from "@/lib/db";
import { Logo } from "../icons";

// First sign-in: people an exec added by email enter their name. Outside (app), so no nav or login gate loop.
export default async function Join() {
  const email = await accessEmail();
  const user = await first<{ id: number; name: string | null }>("SELECT id, name FROM users WHERE email = ?", email);
  const roles = user ? await rolesOf(user.id) : {};
  const clubs = Object.entries(roles);
  if (user?.name && clubs.length) redirect("/");

  return (
    <div className="grid flex-1 place-items-center p-4">
      <div className="card flex w-full max-w-sm flex-col gap-6 p-7 shadow-sm">
        <div className="flex items-center gap-2.5 text-[15px] font-bold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-white"><Logo size={18} /></span>
          duckboard
        </div>
        {clubs.length ? (
          <form action={join} className="flex flex-col gap-4">
            <h1 className="text-xl font-bold text-balance">Join {clubs.map(([id]) => spaceName(Number(id))).join(" and ")}</h1>
            <ul className="flex flex-col gap-1.5">
              {clubs.map(([id, role]) => (
                <li key={id} className="flex items-center justify-between gap-3 rounded-lg bg-bg px-3 py-2.5">
                  <span className="font-medium">{spaceName(Number(id))}</span>
                  <span className="text-muted capitalize">{role}</span>
                </li>
              ))}
            </ul>
            <label className="field">Email<input value={email} readOnly className="bg-bg text-muted" /></label>
            <label className="field">Full name<input name="name" required autoFocus maxLength={100} autoComplete="name" /></label>
            <button className="btn-primary w-full">Join</button>
          </form>
        ) : (
          <>
            <h1 className="text-xl font-bold">You’re not on duckboard yet</h1>
            <p className="text-muted">Signed in as {email}. Ask an exec to add this email.</p>
          </>
        )}
      </div>
    </div>
  );
}
