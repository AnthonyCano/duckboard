// People email their week to WEEK_EMAIL; Cloudflare Email Routing hands the message to the
// worker's email() handler (worker.ts), which saves what readWeekEmail returns. Runs in the
// worker and in plain node tests, so no Next.js and no "@/" imports.
import PostalMime, { addressParser } from "postal-mime";

// The one query this needs. D1Database fits; tests pass a stub.
export type Db = { prepare(sql: string): { bind(...values: unknown[]): { all<T>(): Promise<{ results: T[] }> } } };

export type WeekEmail =
  | { ok: true; userId: number; spaceId: number; body: string }
  | { ok: false; reason: string };

const MAX_RAW = 1024 * 1024; // ponytail: the free plan's CPU budget is small; a week is text, not attachments.
const MAX_BODY = 20_000;

export async function readWeekEmail(
  msg: { raw: string | ArrayBuffer; from: string; to: string },
  env: { WEEK_EMAIL?: string },
  db: Db,
): Promise<WeekEmail> {
  const address = env.WEEK_EMAIL?.trim().toLowerCase();
  if (address && msg.to.trim().toLowerCase() !== address) return { ok: false, reason: "Unknown address" };
  if ((typeof msg.raw === "string" ? msg.raw.length : msg.raw.byteLength) > MAX_RAW) return { ok: false, reason: "Too big; send it as plain text" };

  const email = await PostalMime.parse(msg.raw);
  const sender = senderOf(email, msg.from);
  if (!sender) return { ok: false, reason: "Sender not verified" };

  const spaces = (await db.prepare(
    `SELECT u.id AS user_id, s.id AS space_id, s.name FROM users u
     JOIN space_members m ON m.user_id = u.id JOIN spaces s ON s.id = m.space_id
     WHERE u.email = ?1 AND u.name IS NOT NULL ORDER BY s.id`,
  ).bind(sender).all<{ user_id: number; space_id: number; name: string }>()).results;
  if (!spaces.length) return { ok: false, reason: "This address isn't on duckboard" };

  // ponytail: the subject picks a space by name ("QuackHacks"), else the lowest id. Enough for two spaces.
  const subject = (email.subject ?? "").toLowerCase();
  const space = spaces.find((s) => subject.includes(s.name.toLowerCase())) ?? spaces[0];

  const body = cleanBody(email.text ?? htmlToText(email.html ?? ""));
  if (!body) return { ok: false, reason: "Nothing to add" };
  return { ok: true, userId: space.user_id, spaceId: space.space_id, body };
}

// The From address, lowercased, if Cloudflare vouches for it; otherwise null.
// Rule: Email Routing prepends one Authentication-Results header (authserv-id mx.cloudflare.net) with
// its SPF/DKIM/DMARC verdicts. Only the topmost one is ours to trust: a sender can put fake ones lower
// down. Accept dmarc=pass for the From domain, or dkim=pass whose header.d is the From domain (or a
// parent of it). SPF alone says nothing about the From header. The envelope sender must also be the
// same address as From.
// Not verified yet with real mail: whether Cloudflare always adds the header (if it ever didn't, a
// forged topmost one would be read instead), and whether club mail (UO's Microsoft 365, Gmail) keeps
// envelope sender == From. Forwarded mail and mailing lists rewrite the envelope sender and get rejected.
export function senderOf(email: { headers: { key: string; value: string }[] }, envelopeFrom: string): string | null {
  const froms = email.headers.filter((h) => h.key === "from");
  if (froms.length !== 1) return null;
  const parsed = addressParser(froms[0].value, { flatten: true });
  const from = parsed.length === 1 ? parsed[0].address?.trim().toLowerCase() : undefined;
  if (!from || from !== envelopeFrom.trim().toLowerCase()) return null;
  const domain = from.slice(from.lastIndexOf("@") + 1);

  const header = email.headers.find((h) => h.key === "authentication-results")?.value;
  if (!header) return null;
  const [server, ...results] = header.replace(/\([^()]*\)/g, " ").replace(/\s+/g, " ").toLowerCase().split(";");
  if (server.trim().split(" ")[0] !== "mx.cloudflare.net") return null;

  for (const r of results) {
    const [verdict, ...props] = r.trim().split(" ");
    const prop = (name: string) => props.find((p) => p.startsWith(`${name}=`))?.slice(name.length + 1);
    if (verdict === "dmarc=pass" && (prop("header.from") ?? domain) === domain) return from;
    const d = prop("header.d");
    if (verdict === "dkim=pass" && d && (domain === d || domain.endsWith(`.${d}`))) return from;
  }
  return null;
}

// Drop quoted replies, signatures and phone footers, keep what the person wrote.
export function cleanBody(text: string) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const next = `${line} ${lines[i + 1] ?? ""}`; // Gmail wraps long "On ... wrote:" lines in two.
    if (/^-- ?$/.test(line)) break; // "-- "; quoted-printable decoding can drop the space
    if (/^On .*wrote:\s*$/.test(line) || /^On .*wrote:\s*$/.test(next)) break;
    if (/^-{2,}\s*Original Message\s*-{2,}$/i.test(line.trim())) break; // Outlook
    if (/^From: /.test(line) && /^(Sent|Date): /.test(lines[i + 1] ?? "")) break; // Outlook, no separator
    if (/^_{10,}$/.test(line.trim()) && /^From: /.test(lines[i + 1] ?? "")) break;
    if (line.startsWith(">")) continue;
    if (/^(Sent from my |Sent from (Mail|Outlook|Yahoo)|Get Outlook for )/i.test(line.trim())) continue;
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_BODY);
}

export function htmlToText(html: string) {
  return html
    .replace(/<(head|style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : ""))
    .replace(/&(lt|gt|quot|#39|apos|amp);/g, (_, e) => ({ lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", amp: "&" })[e as string]!)
    .replace(/[ \t]+\n/g, "\n");
}
