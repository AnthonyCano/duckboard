// Turns typed rambles, recordings and photos of notes into week items with Workers AI.
// worker.ts (the email handler) and plain node scripts import this too, so no Next.js
// imports and no "@/" paths.
import { cleanDrafts, type Draft, type KpiRef } from "./items";

const TEXT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const VISION_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
const SPEECH_MODEL = "@cf/openai/whisper-large-v3-turbo";

const mocked = (env: CloudflareEnv) => !!env.AI_MOCK && env.AI_MOCK !== "0";
const wait = () => new Promise((r) => setTimeout(r, 700)); // lets the UI's loading state show

const BULLET = /^\s*(?:[-*•·–—>]+|\d{1,2}[.)]|\[[ xX]?\])\s*/;
const LONG_LINE = 15; // words

// Already one short item per line (what people type by hand), so no AI is needed.
export function isList(text: string): boolean {
  const lines = text.split("\n").map((l) => l.replace(BULLET, "").trim()).filter(Boolean);
  return lines.length > 0 && lines.every((l) => l.split(/\s+/).length <= LONG_LINE && !/[.!?;]\s+\S/.test(l) && !l.endsWith(":"));
}

// A list's lines as items, all marked done or all to-do.
export function listDrafts(text: string, done: boolean): Draft[] {
  return cleanDrafts(text.split("\n").map((l) => ({ body: l.replace(BULLET, ""), done })));
}

// ---- Heuristic splitter: the mock, and the fallback when the model fails ----

const SPLIT = new RegExp(
  [
    String.raw`(?<=[.!?])(?<!\b(?:dr|mr|mrs|ms|prof|st|vs|etc|e\.g|i\.e)\.)\s+`, // sentence ends, not "Prof. Lee"
    String.raw`\s*;\s+`,
    String.raw`,?\s+and then\s+`,
    String.raw`,?\s+and also\s+`,
    String.raw`,\s*also\s+`,
    String.raw`(?<!\b(?:i|we|i'll|we'll|i've|we've|i'm|will|have)\s*)\s+also\s+`, // not "I also emailed"
    String.raw`,?\s+and\s+(?=(?:i|we)(?:'ve|'ll|'m|'re)?\s)`, // "..., and I booked"
  ].join("|"),
  "i",
);
const TODO = /\b(?:needs? to|have to|has to|got to|gotta|still|will|won't|going to|gonna|next week|tomorrow|plan(?:ning)? to|want to|should|todo|to-?do|to do)\b|'ll\b/i;
const HEADER = /^(?:(done|did|finished|completed|this week)|(to-?do|to do|todo|next|next week|still to do|upcoming|plans?))\s*:?$/i;
const FILLER = /\b(?:um+|uh+|erm|hmm+|you know|i mean)\b,?\s*/gi;
const LEAD = /^(?:so|and|then|also|plus|okay|ok|oh|well|yeah|anyway|basically|but|right|alright|after that|other than that|on top of that|this week|for this week)\b[,\s]*/i;
const SUBJECT = /^(?:i|we)(?:'ve|'ll|'m|'re|'d)?\s+/i;
const AUX = /^(?:also|still|just|finally|already|then|really|actually|will|would|should|been|am|are|needs? to|have to|has to|had to|got to|gotta|gonna|going to|want to|wanna|plan(?:ning)? to|ha(?:ve|s)(?!\s+(?:a|an|the|some|no|my|our)\b))\s+/i;
const WHEN = /^(next week|tomorrow|later this week|this weekend)[,\s]+/i;
const TAIL = /(?:,?\s+(?:so yeah|yeah|and stuff|and everything|i guess|i think|or something|or whatever)|\s+(?:and|but|so|then))+$/i;
const EMPTY = /^(?:that'?s (?:it|all|about it)|i think that'?s it|nothing else|yeah|okay|ok|so|hi|hello|hey)$/i;

function strip(re: RegExp, s: string) {
  for (let prev = ""; prev !== s; ) [prev, s] = [s, s.replace(re, "")];
  return s;
}

function tidy(fragment: string): string {
  let s = fragment.replace(BULLET, "").replace(FILLER, "").replace(/^(?:to-?do|to do|need(?:s)? to|still)\s*:\s*/i, "").trim();
  s = strip(LEAD, s);
  const when = s.match(WHEN)?.[1]; // "Next week I'll review X" -> "Review X next week"
  if (when) s = s.slice(s.match(WHEN)![0].length);
  s = strip(AUX, s.replace(SUBJECT, ""));
  s = s.replace(/[\s,;:.]+$/, "").replace(TAIL, "").replace(/[\s,;:.]+$/, "");
  if (when && s) s += ` ${when.toLowerCase()}`;
  if (!/[a-z].*[a-z]/i.test(s) || EMPTY.test(s)) return "";
  return s[0].toUpperCase() + s.slice(1);
}

export function heuristicSplit(text: string): Draft[] {
  const out: Draft[] = [];
  let section: boolean | null = null; // set by "Done:" / "To do:" headers in pasted notes
  for (const line of text.replace(/[’‘]/g, "'").split(/\n+/)) {
    const header = line.replace(BULLET, "").trim().match(HEADER);
    if (header) {
      section = !!header[1];
      continue;
    }
    const box = line.match(/^\s*\[([ xX]?)\]/)?.[1]; // markdown checkboxes
    for (const part of line.split(SPLIT)) {
      const body = tidy(part ?? "");
      if (!body) continue;
      const done = box !== undefined ? box.trim() !== "" : (section ?? !TODO.test(part));
      out.push({ body, done });
    }
  }
  return cleanDrafts(out);
}

// ---- Real models ----

const RULES = `Rules:
- One thing per item. Split sentences that hold several things.
- done is true when it already happened, including work done this week on something ongoing ("Worked on the landing page"). done is false when it still has to happen.
- Done items are in the past tense ("Emailed the sponsor about prizes"). To-do items are imperative ("Book the room for the workshop").
- Keep items short. No "I" or "we", no filler like "um" or "so yeah", no trailing period.
- Use the writer's own words and verbs. Only change the tense, never the verb ("Call the venue" becomes "Called the venue", not "Emailed the venue").
- Keep names, numbers, dates and times exactly as written. Never add anything that isn't there and never guess details.
- Skip greetings, small talk and anything that isn't a task or something achieved.
- Reply with JSON only: {"items":[{"body":"...","done":true}]}. If there is nothing to log, reply {"items":[]}.`;

const SPLIT_PROMPT = `You turn someone's notes about their week in a student club into checklist items.\n${RULES}`;
const IMAGE_PROMPT = `You read a photo of handwritten notes, or a screenshot of notes or a to-do list, and turn them into checklist items for someone's week in a student club.
Read only the notes. Ignore app chrome such as times, battery, buttons, menus and titles.
Ticked, checked or crossed-out items are done, written in the past tense. Unticked boxes are to-do. Otherwise decide from the wording.
${RULES}`;

const ITEMS_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: { type: "object", properties: { body: { type: "string" }, done: { type: "boolean" } }, required: ["body", "done"] },
    },
  },
  required: ["items"],
};
const JSON_MODE = { type: "json_schema" as const, json_schema: ITEMS_SCHEMA };

// JSON mode returns an object, but some models hand back a string (sometimes fenced).
// null means junk.
function parseItems(out: unknown): Draft[] | null {
  let r = (out as { response?: unknown } | null)?.response;
  if (typeof r === "string") {
    try {
      r = JSON.parse(r.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
    } catch {
      return null;
    }
  }
  const items = (r as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return null;
  return cleanDrafts(items.filter((i) => typeof i?.body === "string" && typeof i?.done === "boolean"));
}

function base64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Never fails: a broken model falls back to the heuristic, so typing always works.
export async function splitText(env: CloudflareEnv, text: string): Promise<Draft[]> {
  text = text.slice(0, 20_000);
  if (mocked(env)) {
    await wait();
    return heuristicSplit(text);
  }
  try {
    const out = await env.AI.run(TEXT_MODEL, {
      messages: [{ role: "system", content: SPLIT_PROMPT }, { role: "user", content: text }],
      response_format: JSON_MODE,
      max_tokens: 2048,
      temperature: 0.2,
    });
    const drafts = parseItems(out);
    if (drafts?.length) return drafts;
    console.error("splitText: unusable model output", JSON.stringify(out).slice(0, 500));
  } catch (e) {
    console.error("splitText", e);
  }
  return heuristicSplit(text);
}

const MOCK_RAMBLE =
  "So this week I finished the slides for the intro workshop and I emailed the sponsor about the prize budget. " +
  "I also set up the shared drive for the design team. Um, I still need to book the room for the next general meeting, " +
  "and I have to send the signup form to the club list by Friday. Next week I'm going to review the website copy.";

// Throws when the model fails; the caller shows an error.
export async function transcribe(env: CloudflareEnv, audio: ArrayBuffer, type: string): Promise<string> {
  if (mocked(env)) {
    await wait();
    return MOCK_RAMBLE;
  }
  try {
    // Turbo takes base64 only. vad_filter skips silence, which otherwise makes Whisper hallucinate.
    const out = await env.AI.run(SPEECH_MODEL, { audio: base64(audio), vad_filter: true });
    return (out?.text ?? "").trim();
  } catch (e) {
    console.error("transcribe", type, audio.byteLength, e);
    throw e;
  }
}

const MOCK_PHOTO: Draft[] = [
  { body: "Printed flyers for the info session", done: true },
  { body: "Collected RSVPs for the career panel", done: true },
  { body: "Order snacks for hack night", done: false },
  { body: "Ask the faculty advisor to sign the room request", done: false },
];

// Throws when the model fails or returns junk; [] means it found no notes.
export async function readImage(env: CloudflareEnv, image: ArrayBuffer, type: string): Promise<Draft[]> {
  if (mocked(env)) {
    await wait();
    return MOCK_PHOTO;
  }
  try {
    const out = await env.AI.run(VISION_MODEL, {
      messages: [
        { role: "system", content: IMAGE_PROMPT },
        { role: "user", content: [{ type: "image_url", image_url: { url: `data:${type};base64,${base64(image)}` } }] },
      ],
      response_format: JSON_MODE,
      max_tokens: 2048,
      temperature: 0.2,
    });
    const drafts = parseItems(out);
    if (!drafts) throw new Error(`unusable model output: ${JSON.stringify(out).slice(0, 500)}`);
    return drafts;
  } catch (e) {
    console.error("readImage", type, image.byteLength, e);
    throw e;
  }
}

// ---- Smart KPI logging ----
// An exec's done items are matched to their own KPIs: "Secured $500 from Acme" -> Funding secured +500.
// The person checks every match before it saves (the email path applies them as-is).

const STOP = new Set(["with", "from", "that", "this", "they", "their", "were", "have", "about", "into", "the", "and", "for", "who", "our", "next", "term", "within", "rated", "ready"]);
const words = (t: string) => t.toLowerCase().match(/[a-z]{4,}/g)?.filter((w) => !STOP.has(w)).map((w) => w.slice(0, 5)) ?? [];

// Offline matcher: the mock, and the fallback when the model fails. A shared word stem
// ("secured", "posts", "applications") picks the KPI; the number in the item is the amount.
export function heuristicKpis(drafts: Draft[], kpis: KpiRef[]): Draft[] {
  const stems = kpis.map((k) => new Set(words(k.name)));
  return drafts.map((d) => {
    if (!d.done) return d;
    const mine = new Set(words(d.body));
    let best = -1;
    let score = 0;
    stems.forEach((s, i) => {
      const n = [...s].filter((w) => mine.has(w)).length;
      if (n > score) [best, score] = [i, n];
    });
    if (best < 0) return d;
    const k = kpis[best];
    const num = d.body.replace(/,(?=\d{3})/g, "").match(/\$?\s?(\d+(?:\.\d+)?)\s*(k\b)?\s*(%)?/i);
    let amount = num ? Math.round(Number(num[1]) * (num[2] ? 1000 : 1)) : null;
    if (amount === null && k.kind === "count") amount = 1;
    if (amount === null || (k.kind === "percent" && amount > 100)) return d;
    return { ...d, kpi: k.id, amount };
  });
}

const KPI_PROMPT = `You match items from someone's weekly log to their own KPIs (key performance indicators).
For each item, decide whether it is direct progress on one of the KPIs. Most items are not; only match when the item clearly moves that KPI.
- kpi is the KPI's number from the list, or null.
- amount is a whole number: for "adds up" KPIs, how much this item adds (dollars as a number, a count of things; 1 if the item is one thing); for "latest reading" KPIs, the new value the item states. If a reading has no number, use null for kpi.
Reply with JSON only: {"matches":[{"item":1,"kpi":2,"amount":500}]}, one entry per item, in order.`;

const MATCH_SCHEMA = {
  type: "object",
  properties: {
    matches: {
      type: "array",
      items: {
        type: "object",
        properties: { item: { type: "integer" }, kpi: { type: ["integer", "null"] }, amount: { type: ["integer", "null"] } },
        required: ["item", "kpi", "amount"],
      },
    },
  },
  required: ["matches"],
};

// Never fails: a broken model falls back to the offline matcher.
export async function matchKpis(env: CloudflareEnv, drafts: Draft[], kpis: KpiRef[]): Promise<Draft[]> {
  if (!kpis.length || !drafts.some((d) => d.done)) return drafts;
  if (mocked(env)) return heuristicKpis(drafts, kpis);
  const list = kpis.map((k, i) => `${i + 1}. ${k.name} (${k.kind === "count" || k.kind === "dollars" ? "adds up" : "latest reading"}, ${k.kind}, term target ${k.target})`).join("\n");
  const items = drafts.map((d, i) => `${i + 1}. ${d.done ? "" : "(to-do, never matches) "}${d.body}`).join("\n");
  try {
    const out = await env.AI.run(TEXT_MODEL, {
      messages: [{ role: "system", content: KPI_PROMPT }, { role: "user", content: `KPIs:\n${list}\n\nItems:\n${items}` }],
      response_format: { type: "json_schema" as const, json_schema: MATCH_SCHEMA },
      max_tokens: 1024,
      temperature: 0.1,
    });
    let r = (out as { response?: unknown }).response;
    if (typeof r === "string") r = JSON.parse(r.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
    const matches = (r as { matches?: { item: number; kpi: number | null; amount: number | null }[] })?.matches;
    if (!Array.isArray(matches)) throw new Error("no matches array");
    return drafts.map((d, i) => {
      const m = matches.find((x) => x?.item === i + 1);
      const k = m?.kpi ? kpis[m.kpi - 1] : undefined;
      const amount = typeof m?.amount === "number" && Number.isFinite(m.amount) ? Math.max(0, Math.round(m.amount)) : null;
      if (!d.done || !k || amount === null || (k.kind === "percent" && amount > 100)) return d;
      return { ...d, kpi: k.id, amount };
    });
  } catch (e) {
    console.error("matchKpis", e);
    return heuristicKpis(drafts, kpis);
  }
}
