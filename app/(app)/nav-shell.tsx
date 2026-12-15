"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "../icons";

// The sidebar. On phones it folds into a top bar with a menu button and closes when the page changes.
export function NavShell({ brand, children }: { brand: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  return (
    <nav aria-label="Workspace" className="flex w-full flex-col gap-6 border-b border-line bg-surface px-3.5 py-3 md:sticky md:top-0 md:left-0 md:z-10 md:h-screen md:w-64 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0 md:py-5">
      <div className="flex items-center justify-between gap-2.5">
        {brand}
        <button
          type="button"
          className="btn-icon md:hidden"
          aria-label="Menu"
          aria-expanded={open}
          aria-controls="nav-body"
          onClick={() => setOpenOn(open ? null : path)}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      <div id="nav-body" className={`${open ? "flex" : "hidden"} flex-1 flex-col gap-6 pb-2 md:flex md:pb-0`}>{children}</div>
    </nav>
  );
}
