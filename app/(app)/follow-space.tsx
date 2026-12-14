"use client";

import { useEffect } from "react";
import { followSpace } from "@/app/actions";

export function FollowSpace({ space }: { space: number }) {
  useEffect(() => {
    followSpace(space);
  }, [space]);
  return null;
}
