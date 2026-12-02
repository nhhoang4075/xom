/** Reads the map indicator colours from the design tokens (`--xom-color-*`). Needs the DOM. */
import type { WorldColors } from "@xom/world-view";

/** Colours of zones, labels and the own avatar outline, from the CSS variables of the page. */
export function readWorldColors(): WorldColors {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    text: v("--xom-color-text", "#141417"),
    zone: v("--xom-color-accent", "#3d53d3"),
    zoneLocked: v("--xom-color-lock", "#b04520"),
    zonePrivate: v("--xom-color-role-guest", "#5a5a64"),
    area: v("--xom-color-warning", "#d9940a"),
    self: v("--xom-color-accent", "#3d53d3"),
  };
}
