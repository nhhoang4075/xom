import { useMediaQuery } from "./use-media-query.ts";

export function useReducedMotion(): boolean {
  const system = useMediaQuery("(prefers-reduced-motion: reduce)");
  const chosen = typeof document === "undefined" ? undefined : document.documentElement?.dataset?.motion;
  return chosen === "reduce" || (chosen !== "normal" && system);
}
