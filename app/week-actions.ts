"use server";

// Ways into the weekly log: typed text, a recording, a photo of notes. Anything that needs
// splitting comes back as drafts for the person to check, then saveDrafts stores them.
// These are public POST endpoints, so every argument is checked here.

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { revalidatePath } from "next/cache";
import { isList, listDrafts, readImage, splitText, transcribe } from "@/lib/ai";
import { getUser, type User } from "@/lib/db";
import { type Draft, insertItems } from "@/lib/items";

export type AddResult = { saved: number } | { drafts: Draft[] } | { error: string };

const MB = 1024 * 1024;
const MAX_TEXT = 20_000;
const AUDIO = ["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav", "audio/x-m4a"];
const IMAGE = ["image/jpeg", "image/png", "image/webp"];

const env = () => getCloudflareContext().env;

async function save(user: User, drafts: Draft[]): Promise<AddResult> {
  const saved = await insertItems(env().DB, user.space, user.id, drafts);
  if (!saved) return { error: "Nothing to add" };
  revalidatePath("/week");
  revalidatePath("/exec");
  return { saved };
}

// The uploaded file and its type without ";codecs=...", or null.
function upload(form: unknown, key: string) {
  const file = form instanceof FormData ? form.get(key) : null;
  return file instanceof File ? { file, type: file.type.split(";")[0].trim().toLowerCase() } : null;
}

const found = (drafts: Draft[], what: string): AddResult =>
  drafts.length ? { drafts } : { error: `Couldn't find any items in that ${what}` };

export async function addText(text: string, done: boolean): Promise<AddResult> {
  const user = await getUser();
  if (typeof text !== "string" || !text.trim()) return { error: "Type something first" };
  if (text.length > MAX_TEXT) return { error: "That's too long to add at once" };
  if (isList(text)) return save(user, listDrafts(text, done === true));
  return found(await splitText(env(), text), "text");
}

export async function draftAudio(form: FormData): Promise<AddResult> {
  await getUser();
  const up = upload(form, "audio");
  if (!up?.file.size) return { error: "Couldn't hear anything in that recording" };
  if (!AUDIO.includes(up.type)) return { error: "That recording format isn't supported" };
  if (up.file.size > 10 * MB) return { error: "That recording is too long" };
  let text: string;
  try {
    text = await transcribe(env(), await up.file.arrayBuffer(), up.type);
  } catch {
    return { error: "Couldn't read that recording" }; // transcribe logs it
  }
  if (!text) return { error: "Couldn't hear anything in that recording" };
  return found(await splitText(env(), text.slice(0, MAX_TEXT)), "recording");
}

export async function draftImage(form: FormData): Promise<AddResult> {
  await getUser();
  const up = upload(form, "image");
  if (!up?.file.size) return { error: "Couldn't read that photo" };
  if (!IMAGE.includes(up.type)) return { error: "Use a JPEG, PNG or WebP photo" };
  if (up.file.size > 8 * MB) return { error: "That photo is too big" };
  try {
    return found(await readImage(env(), await up.file.arrayBuffer(), up.type), "photo");
  } catch {
    return { error: "Couldn't read that photo" }; // readImage logs it
  }
}

export async function saveDrafts(drafts: Draft[]): Promise<AddResult> {
  const user = await getUser();
  return save(user, drafts); // insertItems cleans and caps them
}
