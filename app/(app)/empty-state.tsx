import Link from "next/link";
import { COLORS } from "@/lib/db";

const line = "block h-2 rounded-full bg-line";

// A quiet drawing of what will land here, in the app's own card style. Decorative only.
function Art({ kind }: { kind: "cards" | "notifications" | "boards" }) {
  if (kind === "boards") {
    return (
      <span aria-hidden className="flex gap-2">
        {[3, 2, 1].map((n, i) => (
          <span key={i} className="flex w-16 flex-col gap-1.5 rounded-lg bg-list p-1.5">
            {Array.from({ length: n }, (_, j) => (
              <span key={j} className="flex h-6 items-center rounded bg-surface px-1.5 shadow-[0_1px_1px_rgba(9,30,66,0.15)]">
                <span className={`${line} h-1.5 w-full`} />
              </span>
            ))}
          </span>
        ))}
      </span>
    );
  }
  // Cards and notifications: a short stack of rows, the first one in front.
  return (
    <span aria-hidden className="flex w-72 max-w-full flex-col items-center">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="flex h-12 items-center gap-3 rounded-lg border border-line bg-surface px-3 shadow-[0_1px_2px_rgba(9,30,66,0.08)]"
          style={{ width: `${100 - i * 8}%`, marginTop: i ? -40 : 0, zIndex: 3 - i }}
        >
          {/* Only the front row has content; the ones behind are blank edges. */}
          {i > 0 ? null : kind === "cards" ? (
            <span className="h-7 w-1 shrink-0 rounded" style={{ background: COLORS[0] }} />
          ) : (
            <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
          )}
          {i === 0 && (
            <span className="flex flex-1 flex-col gap-1.5">
              <span className={`${line} w-3/4`} />
              <span className={`${line} w-1/3 bg-list`} />
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

export function EmptyState({ kind, title, action, compact }: {
  kind: "cards" | "notifications" | "boards";
  title: string;
  action?: { href: string; label: string };
  compact?: boolean;
}) {
  return (
    <div className={`flex flex-col items-center justify-center gap-5 text-center ${compact ? "card py-10" : "min-h-[60vh]"}`}>
      <Art kind={kind} />
      <div className="flex flex-col items-center gap-3">
        <p className="text-base font-semibold text-balance">{title}</p>
        {action && <Link href={action.href} className="btn-secondary btn-sm">{action.label}</Link>}
      </div>
    </div>
  );
}
