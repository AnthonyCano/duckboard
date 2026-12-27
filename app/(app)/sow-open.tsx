"use client";

import { useState } from "react";
import { decryptFile } from "@/lib/sow-crypto";
import { fileSize } from "./sow-file";

// Download the encrypted SOW and decrypt it here with its password. The password never leaves the browser.
export function SowOpen({ projectId, name, size, type, onReplace, onRemove }: {
  projectId: number;
  name: string;
  size: number;
  type: string;
  onReplace?: () => void;
  onRemove?: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ext = name.split(".").pop()?.toUpperCase().slice(0, 4) ?? "FILE";

  async function open(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/projects/${projectId}/sow`);
      if (!res.ok) throw new Error("You can’t open this file");
      const plain = await decryptFile(await res.arrayBuffer(), password).catch(() => {
        throw new Error("Wrong password");
      });
      const url = URL.createObjectURL(new Blob([plain], { type }));
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setAsking(false);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t open the file");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line-strong p-3 font-normal">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-danger-soft text-[11px] font-bold text-danger">{ext}</span>
        <span className="min-w-0 flex-1">
          <button type="button" onClick={() => setAsking(!asking)} className="block max-w-full truncate text-left font-medium text-accent hover:underline">{name}</button>
          <span className="text-xs text-muted">{fileSize(size)} · Encrypted</span>
        </span>
        {onReplace && <button type="button" className="btn-secondary btn-sm" onClick={onReplace}>Replace</button>}
        {onRemove && <button type="button" aria-label="Remove file" className="btn-icon" onClick={onRemove}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>}
      </div>
      {asking && (
        <form onSubmit={open} className="flex flex-wrap items-end gap-2">
          <label className="field min-w-48 flex-1">
            File password
            <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="off" autoFocus required className="font-mono text-[13px]" />
          </label>
          <button className="btn-primary" disabled={busy || !password}>{busy ? "Opening…" : "Open"}</button>
        </form>
      )}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  );
}
