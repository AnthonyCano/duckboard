import { X } from "../icons";

export const SOW_ACCEPT = ".pdf,.doc,.docx,.md";
export const SOW_MAX = 10 * 1024 * 1024; // keep in sync with saveSow in app/actions.ts

// Checked in the browser before upload; the server checks again.
export function sowProblem(file: File) {
  if (!SOW_ACCEPT.split(",").some((ext) => file.name.toLowerCase().endsWith(ext))) return "Upload a PDF, Word or Markdown file.";
  if (file.size > SOW_MAX) return `${file.name} is ${fileSize(file.size)}. The limit is 10 MB.`;
  return null;
}

export const fileSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

// One uploaded file: type tile, name, size, then Replace / Remove or a download link.
export function SowFile({ name, size, href, onReplace, onRemove }: {
  name: string;
  size: number;
  href?: string;
  onReplace?: () => void;
  onRemove?: () => void;
}) {
  const ext = name.split(".").pop()?.toUpperCase().slice(0, 4) ?? "FILE";
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line-strong p-3 font-normal">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-danger-soft text-[11px] font-bold text-danger">{ext}</span>
      <span className="min-w-0 flex-1">
        {href ? <a href={href} className="block truncate font-medium text-accent hover:underline">{name}</a> : <span className="block truncate font-medium">{name}</span>}
        <span className="text-xs text-muted">{fileSize(size)}</span>
      </span>
      {onReplace && <button type="button" className="btn-secondary btn-sm" onClick={onReplace}>Replace</button>}
      {onRemove && <button type="button" aria-label="Remove file" className="btn-icon" onClick={onRemove}><X /></button>}
    </div>
  );
}
