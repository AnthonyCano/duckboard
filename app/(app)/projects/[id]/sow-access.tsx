import { decideSowRequest, requestSowAccess, revokeSowAccess } from "@/app/actions";
import { all, type Project } from "@/lib/db";
import { approverIds, canOpenSow, openSowRequests, sowApprovers } from "@/lib/sow";
import { Lock, X } from "../../../icons";
import { Avatar } from "../../avatar";
import { whenLabel } from "../../dates";
import { fileSize } from "../../sow-file";
import { SowOpen } from "../../sow-open";
import { SowUpload } from "../../sow-upload";

type Person = { id: number; name: string | null; email: string };
const label = (p: Person | undefined) => p?.name ?? p?.email ?? "";

// The brief's SOW slot. The file may be under NDA: the uploader and the lead open it; anyone else
// asks, and the uploader, the lead and the President all approve. Those three also see every open.
export async function SowSection({ project, me, canManage }: { project: Project; me: number; canManage: boolean }) {
  if (!project.sow_name) {
    if (canManage) return <SowUpload projectId={project.id} file={null} />;
    return project.scope ? null : <p className="font-normal text-muted">No SOW uploaded</p>;
  }
  const file = { name: project.sow_name, size: project.sow_size ?? 0, type: project.sow_type ?? "application/octet-stream" };
  const [canOpen, approvers, requests, grants, opens] = await Promise.all([
    canOpenSow(me, project),
    sowApprovers(project),
    openSowRequests(project.id),
    all<Person & { granted_at: string }>(
      "SELECT u.id, u.name, u.email, g.granted_at FROM sow_grants g JOIN users u ON u.id = g.user_id WHERE g.project_id = ? ORDER BY g.granted_at",
      project.id,
    ),
    all<{ id: number; name: string | null; email: string | null; opened_at: string }>(
      "SELECT o.id, u.name, u.email, o.opened_at FROM sow_opens o LEFT JOIN users u ON u.id = o.user_id WHERE o.project_id = ? ORDER BY o.opened_at DESC LIMIT 30",
      project.id,
    ),
  ]);
  const ids = approverIds(approvers);
  const people = new Map(
    (ids.length ? await all<Person>(`SELECT id, name, email FROM users WHERE id IN (${ids.map(() => "?").join(",")})`, ...ids) : []).map((p) => [p.id, p]),
  );
  const keeper = me === project.sow_owner || me === project.lead_id;
  const approver = ids.includes(me);
  const mine = requests.find((r) => r.user_id === me);

  // Who still has to say yes on a request, by role.
  // One person in two roles is listed once: "Anthony Cano (Uploader, President)".
  const waiting = (r: (typeof requests)[number]) => {
    const open = approvers.filter((a) => a.id === null || !r.approvals.some((x) => x.approver_id === a.id && x.approved));
    const byPerson = Map.groupBy(open, (a) => a.id ?? `none-${a.role}`);
    return [...byPerson.values()].map((roles) => {
      const id = roles[0].id;
      return id === null ? `${roles[0].role} (none set)` : `${label(people.get(id))} (${roles.map((a) => a.role).join(", ")})`;
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {canOpen ? (
        keeper ? <SowUpload projectId={project.id} file={file} /> : <SowOpen projectId={project.id} name={file.name} size={file.size} type={file.type} />
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line-strong p-3 font-normal">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-list text-muted"><Lock size={18} /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{file.name}</span>
            <span className="text-xs text-muted">{fileSize(file.size)} · {mine ? `Asked, waiting on ${waiting(mine).join(", ")}` : "Needs approval to open"}</span>
          </span>
          {!mine && <form action={requestSowAccess.bind(null, project.id)}><button className="btn-secondary btn-sm">Ask to open</button></form>}
        </div>
      )}

      {(canOpen || approver) && (
        <div className="flex flex-col gap-1.5">
          <h4 className="text-[13px] font-semibold">Can open it</h4>
          <ul className="flex flex-col gap-1 font-normal">
            {approvers.filter((a) => a.role !== "President" && a.id !== null).map((a) => (
              <li key={a.role} className="flex items-center gap-2"><Avatar person={people.get(a.id!)!} size={22} />{label(people.get(a.id!))}<span className="text-xs text-muted">{a.role}</span></li>
            ))}
            {grants.map((g) => (
              <li key={g.id} className="flex items-center gap-2">
                <Avatar person={g} size={22} />{label(g)}<span className="text-xs text-muted">Approved</span>
                {keeper && <form action={revokeSowAccess.bind(null, project.id, g.id)} className="ml-auto"><button className="btn-icon h-7 w-7 hover:text-danger" aria-label={`Remove ${label(g)}’s access`}><X size={14} /></button></form>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {approver && requests.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h4 className="text-[13px] font-semibold">Asking to open it</h4>
          <ul className="flex flex-col gap-2 font-normal">
            {requests.map((r) => {
              const decided = r.approvals.some((a) => a.approver_id === me);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-bg px-3 py-2">
                  <Avatar person={r} size={22} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{label(r)}</span>
                    <span className="block text-xs text-muted">Waiting on {waiting(r).join(", ")}</span>
                  </span>
                  {!decided && (
                    <>
                      <form action={decideSowRequest.bind(null, r.id, false)}><button className="btn-ghost btn-sm">Decline</button></form>
                      <form action={decideSowRequest.bind(null, r.id, true)}><button className="btn-primary btn-sm">Approve</button></form>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {approver && (
        <div className="flex flex-col gap-1.5">
          <h4 className="text-[13px] font-semibold">Opened</h4>
          {opens.length === 0 ? <p className="font-normal text-muted">Not opened yet</p> : (
            <ul className="flex flex-col gap-0.5 font-normal">
              {opens.map((o) => <li key={o.id} className="flex gap-2"><span>{o.name ?? o.email ?? "Former member"}</span><span className="text-muted tabular-nums">{whenLabel(o.opened_at)}</span></li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
