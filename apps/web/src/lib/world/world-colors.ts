import type { WorldColors } from "@xom/world-view";

export function readWorldColors(): WorldColors {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    zone: v("--xom-color-accent", "#3d53d3"),
    zoneLocked: v("--xom-color-lock", "#b04520"),
    zonePrivate: v("--xom-color-role-guest", "#5a5a64"),
    area: v("--xom-color-warning", "#d9940a"),
    self: v("--xom-color-accent", "#3d53d3"),
    surface: v("--xom-color-surface", "#ffffff"),
    focusing: v("--xom-color-presence-focusing", "#8259ee"),
    event: v("--xom-color-accent", "#3d53d3"),
    eventText: v("--xom-color-on-accent", "#ffffff"),
    presence: {
      online: v("--xom-color-presence-online", "#22a55a"),
      away: v("--xom-color-presence-away", "#c98500"),
      busy: v("--xom-color-presence-busy", "#e04848"),
      offline: v("--xom-color-presence-offline", "#8a8a94"),
    },
  };
}
