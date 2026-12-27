// SOWs are encrypted in the browser before upload, so the server and Cloudflare only ever hold
// ciphertext. The password never leaves the browser; the uploader shares it with approved people.
// Format: "DBSOW1" | salt (16) | iv (12) | AES-256-GCM ciphertext. Key: PBKDF2-SHA256, 600,000 rounds.
export const MAGIC = new TextEncoder().encode("DBSOW1");
const ROUNDS = 600_000;

async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ROUNDS, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptFile(file: File, password: string): Promise<File> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(password, salt), await file.arrayBuffer());
  // Same name, so the server still knows the type; the bytes are ciphertext.
  return new File([MAGIC, salt, iv, data], file.name, { type: "application/octet-stream" });
}

// Throws on a wrong password (AES-GCM fails its check) or a file that isn't ours.
export async function decryptFile(buf: ArrayBuffer, password: string): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(buf);
  if (!isEncrypted(bytes)) throw new Error("Not an encrypted SOW");
  const salt = bytes.slice(6, 22);
  const iv = bytes.slice(22, 34);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv }, await key(password, salt), bytes.slice(34));
}

export const isEncrypted = (bytes: Uint8Array) => bytes.length > 34 && MAGIC.every((b, i) => bytes[i] === b);

// 4 groups of 5 letters and digits, about 100 bits: strong, and readable aloud.
export function newPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const r = crypto.getRandomValues(new Uint8Array(20));
  return [...r].map((n) => abc[n % abc.length]).join("").match(/.{5}/g)!.join("-");
}

export const MIN_PASSWORD = 10;
