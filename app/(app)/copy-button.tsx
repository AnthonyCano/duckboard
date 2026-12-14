"use client";

import { useState } from "react";

export function CopyButton({ text, children, className = "btn-secondary", label }: { text: string; children: React.ReactNode; className?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      <span aria-live="polite" className="contents">{copied ? "Copied" : children}</span>
    </button>
  );
}
