import type { MapDoor } from "@xom/core/sim";
import type Phaser from "phaser";
import { zoomLevel } from "#src/camera/zoom.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import type { NameTag, NameTags } from "#src/scene/name-tags.ts";
import type { WorldColors, ZoneSnapshot } from "#src/scene-input.ts";
import {
  eventSignContent,
  eventSignPoint,
  type SignPoints,
  signPointsOf,
  signText,
} from "#src/zone/event-sign.ts";

const TEXT_MAX_WIDTH_PX = 240;
const FONT_SIZE_PX = 13;
const FONT_FALLBACK = "system-ui, sans-serif";
const CALENDAR_PATH =
  "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18";

export class EventSigns {
  private readonly points: ReadonlyMap<string, SignPoints>;
  private readonly tags = new Map<string, NameTag>();
  private measure: CanvasRenderingContext2D | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    map: RenderMap,
    doors: readonly MapDoor[],
    private readonly colors: WorldColors,
    private readonly nameTags: NameTags,
  ) {
    this.points = signPointsOf(map, doors);
  }

  update(zones: Iterable<ZoneSnapshot>, zoom: number): void {
    const level = zoomLevel(zoom);
    const live = new Set<string>();
    for (const zone of zones) {
      const points = this.points.get(zone.mapKey);
      if (!points || zone.eventTitle === null) continue;
      live.add(zone.mapKey);
      const { x, y } = eventSignPoint(level, points);
      const tag = this.tagOf(zone.mapKey);
      const content = eventSignContent(level, zone.eventTitle, zone.eventTime);
      if (content.kind === "icon") {
        tag.set("", this.colors.eventText, x, y);
        tag.setPadded(false);
        tag.setIcon(true);
      } else {
        const widthOf = this.widthOf();
        tag.set(signText(content, TEXT_MAX_WIDTH_PX, widthOf), this.colors.eventText, x, y);
        tag.setPadded(true);
        tag.setIcon(false);
      }
    }
    for (const [mapKey, tag] of this.tags) {
      if (live.has(mapKey)) continue;
      tag.remove();
      this.tags.delete(mapKey);
    }
  }

  private tagOf(mapKey: string): NameTag {
    const current = this.tags.get(mapKey);
    if (current) return current;
    const tag = this.nameTags.createSign(this.colors.event, this.colors.eventText, CALENDAR_PATH);
    this.tags.set(mapKey, tag);
    return tag;
  }

  private widthOf(): (text: string) => number {
    if (!this.measure) {
      const g = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
      const family = getComputedStyle(this.scene.game.canvas).getPropertyValue("--xom-font-sans").trim();
      g.font = `600 ${FONT_SIZE_PX}px ${family || FONT_FALLBACK}`;
      this.measure = g;
    }
    const g = this.measure;
    return (text) => g.measureText(text).width;
  }
}
