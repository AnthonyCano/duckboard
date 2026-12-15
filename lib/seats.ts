// Exec seats from the club's exec structure: what each one is for, and the KPIs it starts with.
// Every KPI reads higher-is-better. Targets are per term; each exec tunes their own after adding them.
export type KpiKind = "count" | "dollars" | "level" | "percent";

export const KINDS: Record<KpiKind, string> = {
  count: "Count, adds up",
  dollars: "Dollars, adds up",
  level: "Number, latest",
  percent: "Percent, latest",
};
export const addsUp = (k: KpiKind) => k === "count" || k === "dollars";

export const SEATS: Record<string, { north: string; kpis: [name: string, target: number, kind: KpiKind][] }> = {
  President: {
    north: "Every seat hits its objective, and the club keeps moving toward the frontier with the resources to get there",
    kpis: [
      ["Term priorities on track", 5, "level"],
      ["Funding secured", 5000, "dollars"],
      ["Partner opportunities secured", 3, "count"],
      ["Visits and speakers rated worthwhile", 4, "count"],
    ],
  },
  "Vice President": {
    north: "Money in, money out, nothing frozen, and members who belong",
    kpis: [
      ["Budget lines on or under plan", 100, "percent"],
      ["Reimbursements paid within two weeks", 100, "percent"],
      ["Tech Team emails sent on time", 20, "count"],
      ["Events with no logistics misses", 8, "count"],
      ["Members who feel part of the club", 80, "percent"],
      ["Governance deadlines met", 100, "percent"],
    ],
  },
  "Director of Projects": {
    north: "Every project is a good experience for members and delivers high-quality work on time",
    kpis: [
      ["Next term’s projects signed with a PL", 6, "level"],
      ["Projects on time and to standard", 90, "percent"],
      ["Clients who would hire us again", 90, "percent"],
      ["Members ready to lead a pod", 6, "level"],
      ["QuackHacks budget covered by sponsors", 100, "percent"],
      ["QuackHacks participants who applied", 15, "count"],
    ],
  },
  "Director of Education": {
    north: "Every member leaves more AI-fluent and more employable",
    kpis: [
      ["Attendees who applied or joined a program", 15, "count"],
      ["Returning attendees at the last meeting", 30, "level"],
      ["New members signed off and active at week 10", 80, "percent"],
      ["PLs rating member work 4 or 5", 75, "percent"],
      ["PLs rating new members ready, 4 or 5", 75, "percent"],
    ],
  },
  // ponytail: the structure doc leaves Media's KPIs blank; these are proposals until the seat sets its own.
  "Director of Media": {
    north: "Students know what the club does and where to be, and partners have our best work in hand",
    kpis: [
      ["Applications received", 60, "count"],
      ["Posts published", 20, "count"],
      ["Recaps and case studies finished", 4, "count"],
    ],
  },
};
