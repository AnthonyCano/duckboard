"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Sidebar link that highlights the page you're on.
export function NavLink({ href, icon, count, compact, children }: {
  href: string;
  icon: React.ReactNode;
  count?: number;
  compact?: boolean;
  children: React.ReactNode;
}) {
  const active = usePathname() === href;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-lg px-2.5 ${compact ? "py-1.5" : "py-2"} ${
        active ? "bg-accent-soft font-semibold text-accent" : "text-ink hover:bg-bg"
      }`}
    >
      <span className="grid w-4 shrink-0 place-items-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {!!count && <span className="rounded-full bg-accent px-2 text-[11px] leading-5 font-semibold text-white">{count}</span>}
    </Link>
  );
}
