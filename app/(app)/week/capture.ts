// Browser-only helpers for the week box: record the mic, shrink a photo. Plain functions, no React,
// so they can be driven from a test page or the console.

export const MAX_RECORD_MS = 10 * 60_000;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export class CaptureError extends Error {}

// Opus in WebM where it exists (Chrome, Firefox), else AAC in MP4 (Safari).
export function pickAudioType(): string | undefined {
  return ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
}

export type Recording = {
  // Resolves with the audio once recording ends, by stop() or at maxMs. null when discarded.
  done: Promise<File | null>;
  stop(discard?: boolean): void;
  startedAt: number;
};

// Asks for the mic and starts recording. The mic is released as soon as recording ends.
export async function startRecording(maxMs = MAX_RECORD_MS): Promise<Recording> {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new CaptureError("This browser can’t record audio.");
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === "NotAllowedError" || name === "SecurityError") throw new CaptureError("Microphone is blocked. Allow it in your browser’s site settings.");
    if (name === "NotFoundError") throw new CaptureError("No microphone found.");
    throw new CaptureError("Couldn’t start the microphone.");
  }
  const type = pickAudioType();
  // Speech only: 32 kbps keeps ten minutes near 2.4 MB, well under the upload cap.
  const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 32_000 });
  const chunks: Blob[] = [];
  let discarded = false;
  const release = () => stream.getTracks().forEach((t) => t.stop());

  const done = new Promise<File | null>((resolve, reject) => {
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = () => { release(); reject(new CaptureError("Recording stopped unexpectedly.")); };
    recorder.onstop = () => {
      release();
      clearTimeout(timer);
      if (discarded) return resolve(null);
      const mime = (recorder.mimeType || type || "audio/webm").split(";")[0];
      const file = new File(chunks, `week.${mime.includes("mp4") ? "mp4" : "webm"}`, { type: mime });
      if (!file.size) return reject(new CaptureError("Nothing was recorded."));
      if (file.size > MAX_AUDIO_BYTES) return reject(new CaptureError("That recording is too long to send."));
      resolve(file);
    };
  });
  const timer = setTimeout(() => recorder.state !== "inactive" && recorder.stop(), maxMs);
  recorder.start(1000);

  return {
    done,
    startedAt: Date.now(),
    stop(discard = false) {
      discarded = discard;
      if (recorder.state !== "inactive") recorder.stop();
      else release();
    },
  };
}

// Scales a photo down to maxSide on its long edge and re-encodes it as JPEG. Never scales up.
export async function shrinkImage(file: File, maxSide = 1600, quality = 0.85): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new CaptureError("Couldn’t open that photo. Try a JPEG or PNG.");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  // JPEG has no alpha: paint white under transparent PNGs instead of black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
  if (!blob) throw new CaptureError("Couldn’t open that photo. Try a JPEG or PNG.");
  return new File([blob], "notes.jpg", { type: "image/jpeg" });
}

// "0:07", "4:32", "10:00"
export const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
