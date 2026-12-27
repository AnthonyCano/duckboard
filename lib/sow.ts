import { all, first, type Project } from "./db";

// Who decides on SOW access: the exec who uploaded it, the project lead and the club's President.
// One person in two of these roles approves once. A missing role (no lead yet, no President seat)
// holds every request until it's filled.
export type Approver = { role: "Uploader" | "Lead" | "President"; id: number | null };

export async function sowApprovers(project: Pick<Project, "space_id" | "lead_id"> & { sow_owner: number | null }): Promise<Approver[]> {
  const president = await first<{ user_id: number }>(
    "SELECT user_id FROM space_members WHERE space_id = ? AND role = 'exec' AND seat = 'President' LIMIT 1",
    project.space_id,
  );
  return [
    { role: "Uploader", id: project.sow_owner },
    { role: "Lead", id: project.lead_id },
    { role: "President", id: president?.user_id ?? null },
  ];
}

export const approverIds = (a: Approver[]) => [...new Set(a.map((x) => x.id).filter((id): id is number => id !== null))];

// Only the uploader, the lead and people granted access open the file. Being an exec isn't enough.
export async function canOpenSow(userId: number, project: Pick<Project, "id" | "lead_id"> & { sow_owner: number | null }) {
  if (userId === project.sow_owner || userId === project.lead_id) return true;
  return !!(await first("SELECT 1 FROM sow_grants WHERE project_id = ? AND user_id = ?", project.id, userId));
}

export type SowRequest = { id: number; user_id: number; name: string | null; email: string; created_at: string; approvals: { approver_id: number; approved: number }[] };

export async function openSowRequests(projectId: number): Promise<SowRequest[]> {
  const requests = await all<Omit<SowRequest, "approvals">>(
    `SELECT r.id, r.user_id, u.name, u.email, r.created_at FROM sow_requests r JOIN users u ON u.id = r.user_id
     WHERE r.project_id = ? AND r.closed_at IS NULL ORDER BY r.created_at`,
    projectId,
  );
  const approvals = requests.length
    ? await all<{ request_id: number; approver_id: number; approved: number }>(
        `SELECT request_id, approver_id, approved FROM sow_approvals WHERE request_id IN (${requests.map(() => "?").join(",")})`,
        ...requests.map((r) => r.id),
      )
    : [];
  return requests.map((r) => ({ ...r, approvals: approvals.filter((a) => a.request_id === r.id) }));
}
