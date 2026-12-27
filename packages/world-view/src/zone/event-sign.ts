import type { MapDoor } from "@xom/core/sim";
import { TILE_PX } from "@xom/protocol/enums";
import type { ZoomLevel } from "#src/camera/zoom.ts";
import { ART_SCALE, type RenderMap, type RenderZone } from "#src/maps/render-map.ts";

export const EVENT_CHIP_TEXT = "Đang có lịch";

export const DOOR_ART_TOP_INSET_PX = 16;

export interface SignPoint {
  x: number;
  y: number;
}

export interface SignPoints {
  door: SignPoint;
  label: SignPoint;
}

export type EventSignContent = { kind: "text"; text: string; time?: string } | { kind: "icon" };

export function eventSignContent(level: ZoomLevel, title: string, time: string | null): EventSignContent {
  if (level === "far") return { kind: "icon" };
  if (level === "mid") return { kind: "text", text: EVENT_CHIP_TEXT };
  const text = `${EVENT_CHIP_TEXT}: ${title.replace(/\s+/g, " ").trim()}`;
  return time === null ? { kind: "text", text } : { kind: "text", text, time };
}

export function signText(
  { text, time }: { text: string; time?: string },
  maxWidth: number,
  widthOf: (text: string) => number,
): string {
  const name = fitText(text, maxWidth, widthOf);
  return time === undefined ? name : `${name} · ${time}`;
}

export function eventSignPoint(level: ZoomLevel, points: SignPoints): SignPoint {
  return level === "near" ? points.door : points.label;
}

export function fitText(text: string, maxWidth: number, widthOf: (text: string) => number): string {
  if (widthOf(text) <= maxWidth) return text;
  const chars = [...text];
  let fits = 0;
  let over = chars.length;
  while (over - fits > 1) {
    const middle = Math.floor((fits + over) / 2);
    if (widthOf(`${chars.slice(0, middle).join("").trimEnd()}…`) <= maxWidth) fits = middle;
    else over = middle;
  }
  return `${chars.slice(0, fits).join("").trimEnd()}…`;
}

const topEdgeCentre = ({ rect }: RenderZone): SignPoint => ({
  x: (rect.tx + rect.tw / 2) * TILE_PX,
  y: rect.ty * TILE_PX,
});

export function signPointsOf(
  map: Pick<RenderMap, "zones" | "items" | "itemKinds">,
  doors: readonly Pick<MapDoor, "doorKey" | "zoneKey">[],
): ReadonlyMap<string, SignPoints> {
  const frames = new Map(map.itemKinds.map((kind) => [kind.key, kind.frame]));
  return new Map(
    map.zones.map((zone) => {
      const label = topEdgeCentre(zone);
      const doorKeys = new Set(doors.filter((d) => d.zoneKey === zone.mapKey).map((d) => d.doorKey));
      const item = map.items.find((i) => i.doorKey !== undefined && doorKeys.has(i.doorKey));
      const frame = item && frames.get(item.key);
      const door = frame
        ? { x: item.x + (frame.w * ART_SCALE) / 2, y: item.y - frame.h * ART_SCALE + DOOR_ART_TOP_INSET_PX }
        : label;
      return [zone.mapKey, { door, label }] as const;
    }),
  );
}
