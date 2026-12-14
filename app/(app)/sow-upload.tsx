"use client";

import { useRef, useState } from "react";
import { removeSow, uploadSow } from "@/app/actions";
import { Upload } from "../icons";
import { SowFile, SOW_ACCEPT, sowProblem } from "./sow-file";

// The project brief's SOW slot: uploads as soon as a file is picked.
export function SowUpload({ projectId, file }: { projectId: number; file: { name: string; size: number } | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <form action={uploadSow.bind(null, projectId)} className="flex flex-col gap-2">
      {file && (
        <SowFile
          name={file.name}
          size={file.size}
          href={`/projects/${projectId}/sow`}
          onReplace={() => input.current?.click()}
          onRemove={() => confirm(`Remove ${file.name}?`) && removeSow(projectId)}
        />
      )}
      <label className={`${file ? "sr-only" : "flex"} h-16 cursor-pointer items-center justify-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-[#aab3c0] bg-bg font-medium text-ink-2 hover:border-accent hover:text-accent`}>
        <Upload size={18} />Upload SOW
        <input ref={input} type="file" name="sow" accept={SOW_ACCEPT} className="sr-only" onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          const problem = f ? sowProblem(f) : null;
          setError(problem);
          if (problem) e.currentTarget.value = "";
          else if (f) e.currentTarget.form?.requestSubmit();
        }} />
      </label>
      {error && <p role="alert" className="font-normal text-danger">{error}</p>}
    </form>
  );
}
