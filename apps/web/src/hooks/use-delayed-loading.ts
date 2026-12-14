"use client";

import { SKELETON_DELAY_MS } from "@xom/ui";
import { useEffect, useState } from "react";

export function useDelayedLoading(pending: boolean) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!pending) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), SKELETON_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);

  return pending && visible;
}
