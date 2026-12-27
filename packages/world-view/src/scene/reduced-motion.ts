export function prefersReducedMotion(): boolean {
  const chosen = document.documentElement.dataset.motion;
  if (chosen) return chosen === "reduce";
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
