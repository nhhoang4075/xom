import { useCallback, useState } from "react";

export function useOverflowing() {
  const [overflowing, setOverflowing] = useState(false);
  const ref = useCallback((area: HTMLElement | null) => {
    if (!area || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setOverflowing(area.scrollHeight > area.clientHeight));
    observer.observe(area);
    for (const child of area.children) observer.observe(child);
    return () => observer.disconnect();
  }, []);
  return { ref, overflowing };
}
