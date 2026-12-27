"use client";

import { useRef, useState } from "react";
import { removeSow, uploadSow } from "@/app/actions";
import { encryptFile, MIN_PASSWORD } from "@/lib/sow-crypto";
import { Upload } from "../icons";
import { SowFile, SOW_ACCEPT, sowProblem } from "./sow-file";
import { SowOpen } from "./sow-open";
import { SowPassword } from "./sow-password";

// The project brief's SOW slot for its keepers. A picked file is encrypted here with a password
// before upload; only ciphertext reaches the server.
export function SowUpload({ projectId, file }: { projectId: number; file: { name: string; size: number; type: string } | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function cancel() {
    setPicked(null);
    setPassword("");
    setError(null);
    if (input.current) input.current.value = "";
  }

  async function upload() {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("sow", await encryptFile(picked, password));
      await uploadSow(projectId, form);
      cancel();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {file && !picked && (
        <SowOpen
          projectId={projectId}
          name={file.name}
          size={file.size}
          type={file.type}
          onReplace={() => input.current?.click()}
          onRemove={() => confirm(`Remove ${file.name}?`) && removeSow(projectId)}
        />
      )}
      <label className={`${file || picked ? "sr-only" : "flex"} h-16 cursor-pointer items-center justify-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-[#aab3c0] bg-bg font-medium text-ink-2 hover:border-accent hover:text-accent`}>
        <Upload size={18} />Upload SOW
        <input ref={input} type="file" accept={SOW_ACCEPT} className="sr-only" onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          const problem = f ? sowProblem(f) : null;
          setError(problem);
          setPicked(problem ? null : f ?? null);
        }} />
      </label>
      {picked && (
        <div className="flex flex-col gap-3 rounded-xl border border-line-strong p-3">
          <SowFile name={picked.name} size={picked.size} />
          <SowPassword value={password} onChange={setPassword} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={cancel}>Cancel</button>
            <button type="button" className="btn-primary" disabled={busy || password.length < MIN_PASSWORD} onClick={upload}>{busy ? "Encrypting…" : "Encrypt and upload"}</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="font-normal text-danger">{error}</p>}
    </div>
  );
}
