import Link from "next/link";
import { notFound } from "next/navigation";
import { saveReview } from "@/app/actions";
import { getUser } from "@/lib/db";
import { CRITERIA, REVIEW_SPACE, reviewSlots, type ReviewSlot } from "@/lib/reviews";
import { Avatar } from "../avatar";
import { termLabel } from "../dates";
import { EmptyState } from "../empty-state";

function ReviewForm({ slot }: { slot: ReviewSlot }) {
  const saved = slot.delivery !== null;
  return (
    <form action={saveReview.bind(null, slot.project_id, slot.reviewee_id)} className="card flex flex-col gap-5 p-5">
      <div className="flex items-center gap-3">
        <Avatar person={slot} size={36} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{slot.name}</div>
          <div className="text-xs text-muted">{slot.is_lead ? "Project lead" : "Teammate"}</div>
        </div>
        <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${saved ? "bg-ok-soft text-ok" : "bg-list text-muted"}`}>
          {saved ? "Reviewed" : "To review"}
        </span>
      </div>
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        {CRITERIA.map(([key, label]) => (
          <fieldset key={key} className="flex flex-col gap-2">
            <legend className="mb-2 text-[13px] font-semibold">{label}</legend>
            <div className="flex gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="relative">
                  <input type="radio" name={key} value={n} required defaultChecked={slot[key] === n} className="peer sr-only" aria-label={`${label}: ${n} of 5`} />
                  <span className="grid h-10 w-10 cursor-pointer place-items-center rounded-lg border border-line-strong bg-surface font-semibold text-ink-2 tabular-nums transition-[background-color,border-color,color] duration-150 hover:border-accent peer-checked:border-accent peer-checked:bg-accent peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40">
                    {n}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <label className="field">Note
        <textarea name="note" rows={3} maxLength={3000} defaultValue={slot.note ?? ""} className="resize-y font-normal" />
      </label>
      <button className="btn-primary self-end">{saved ? "Update review" : "Save review"}</button>
    </form>
  );
}

// End-of-term reviews: one form per teammate on each closed project.
export default async function Reviews() {
  const user = await getUser();
  if (user.space !== REVIEW_SPACE) notFound();
  const slots = await reviewSlots(user.id);
  const projects = [...new Map(slots.map((s) => [s.project_id, s])).values()];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-7 md:px-12">
      <h1 className="text-2xl leading-10 font-bold text-balance">Reviews</h1>
      {projects.length === 0 && <EmptyState kind="cards" compact title="Nothing to review yet" />}
      {projects.map((p) => {
        const mine = slots.filter((s) => s.project_id === p.project_id);
        const done = mine.filter((s) => s.delivery !== null).length;
        return (
          <section key={p.project_id} className="flex flex-col gap-3.5">
            <header className="flex items-center gap-3">
              <span className="h-3.5 w-3.5 rounded" style={{ background: p.color }} aria-hidden />
              <h2 className="text-[15px] font-semibold"><Link href={`/projects/${p.project_id}`} className="hover:text-accent hover:underline">{p.project}</Link></h2>
              <span className="text-muted">{p.term ? termLabel(p.term) : ""}</span>
              <span className="ml-auto text-[13px] text-muted tabular-nums">{done} of {mine.length} done</span>
            </header>
            {mine.map((s) => <ReviewForm key={s.reviewee_id} slot={s} />)}
          </section>
        );
      })}
    </div>
  );
}
