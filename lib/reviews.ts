import "server-only";
import { all, type User } from "./db";

// Reviews only happen on the AI Tech Team.
export const REVIEW_SPACE = 1;
export const CRITERIA = [
  ["delivery", "Delivery"],
  ["communication", "Communication"],
  ["quality", "Quality"],
  ["teamwork", "Teamwork"],
] as const;
export type Criterion = (typeof CRITERIA)[number][0];
export type Scores = Record<Criterion, number>;

export type ReviewSlot = {
  project_id: number; project: string; term: number | null; color: string;
  reviewee_id: number; name: string; email: string; is_lead: number;
} & { [K in Criterion]: number | null } & { note: string | null };

// Everyone the user should review: their teammates on closed Tech Team projects, lead included,
// with the ones still to do first.
export function reviewSlots(userId: number) {
  return all<ReviewSlot>(
    `SELECT p.id AS project_id, p.name AS project, p.term, p.color,
       u.id AS reviewee_id, u.name, u.email, them.role = 'lead' AS is_lead,
       r.delivery, r.communication, r.quality, r.teamwork, r.note
     FROM project_members me
     JOIN projects p ON p.id = me.project_id AND p.closed_at IS NOT NULL AND p.space_id = ?2
     JOIN project_members them ON them.project_id = p.id AND them.user_id != me.user_id
     JOIN users u ON u.id = them.user_id
     LEFT JOIN reviews r ON r.project_id = p.id AND r.reviewer_id = me.user_id AND r.reviewee_id = u.id
     WHERE me.user_id = ?1
     ORDER BY p.closed_at DESC, p.id, r.delivery IS NOT NULL, them.role = 'lead' DESC, u.name COLLATE NOCASE`,
    userId,
    REVIEW_SPACE,
  );
}

export type Review = Scores & { project_id: number; project: string; term: number | null; reviewer: string | null; as_lead: number; note: string | null };

// Reviews about a person that the viewer may read. Nobody reads reviews about themselves.
// Execs read all of them; a lead reads the ones written on projects they led, which never
// includes reviews of the lead (that would be themselves).
export function reviewsAbout(viewer: User, personId: number) {
  if (personId === viewer.id || viewer.space !== REVIEW_SPACE) return Promise.resolve([] as Review[]);
  const exec = viewer.roles[REVIEW_SPACE] === "exec";
  return all<Review>(
    `SELECT r.project_id, p.name AS project, p.term, w.name AS reviewer,
       r.delivery, r.communication, r.quality, r.teamwork, r.note,
       EXISTS (SELECT 1 FROM project_roles x WHERE x.project_id = r.project_id AND x.user_id = r.reviewee_id AND x.role = 'lead' AND x.ended_at IS NULL) AS as_lead
     FROM reviews r JOIN projects p ON p.id = r.project_id AND p.space_id = ?3
     LEFT JOIN users w ON w.id = r.reviewer_id
     WHERE r.reviewee_id = ?1
       AND (?4 OR r.project_id IN (SELECT project_id FROM project_roles WHERE user_id = ?2 AND role = 'lead'))
     ORDER BY p.term DESC, r.updated_at DESC`,
    personId,
    viewer.id,
    REVIEW_SPACE,
    exec ? 1 : 0,
  );
}
