import { useCallback, useEffect, useRef, useState } from "react";
import { nextPanel, type PanelId } from "./side-panel-state.ts";

export function useSidePanel(focusMap: () => void) {
  const [panel, setPanel] = useState<PanelId | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  const toggle = useCallback((id: PanelId, from: HTMLElement) => {
    opener.current = from;
    setPanel((current) => nextPanel(current, id));
  }, []);

  const open = useCallback((id: PanelId) => setPanel(id), []);

  const closeToOpener = useCallback(() => {
    setPanel(null);
    opener.current?.focus();
  }, []);

  useEffect(() => {
    if (!panel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setPanel(null);
      focusMap();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panel, focusMap]);

  return { panel, toggle, open, closeToOpener };
}
