import { redirect } from "next/navigation";
import { join } from "@/app/actions";
import { accessEmail, first, joinCode } from "@/lib/db";
import { Logo } from "../icons";

// Onboarding: people arrive here from the link an exec shares. Outside (app), so no nav or login gate loop.
export default async function Join({ searchParams }: PageProps<"/join">) {
  const email = await accessEmail();
  const code = String((await searchParams).code ?? "");
  const user = await first<{ name: string | null }>("SELECT name FROM users WHERE email = ?", email);
  if (user?.name) redirect("/");
  const allowed = !!user || code === (await joinCode());

  return (
    <div className="grid flex-1 place-items-center p-4">
      <div className="card flex w-full max-w-sm flex-col gap-6 p-7 shadow-sm">
        <div className="flex items-center gap-2.5 text-[15px] font-bold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-white"><Logo size={18} /></span>
          duckboard
        </div>
        {allowed ? (
          <form action={join} className="flex flex-col gap-4">
            <h1 className="text-xl font-bold">Join the team</h1>
            <input type="hidden" name="code" value={code} />
            <label className="field">Email<input value={email} readOnly className="bg-bg text-muted" /></label>
            <label className="field">Full name<input name="name" required autoFocus maxLength={100} autoComplete="name" /></label>
            <button className="btn-primary w-full">Join</button>
          </form>
        ) : (
          <>
            <h1 className="text-xl font-bold">You&apos;re not on the team yet</h1>
            <p className="text-muted">Signed in as {email}. Ask an exec for the onboarding link.</p>
          </>
        )}
      </div>
    </div>
  );
}
