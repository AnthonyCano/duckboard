"use client";

import { useEffect } from "react";

// Opens a popover once when the page loads, e.g. the project brief from a SOW access notification.
export function OpenOnLoad({ id }: { id: string }) {
  useEffect(() => {
    const el = document.getElementById(id);
    if (el && !el.matches(":popover-open")) el.showPopover();
  }, [id]);
  return null;
}
