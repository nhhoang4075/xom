/** Zone tint/outline (floor level) and zone labels (map indicators, constant on-screen size). */

import { TILE_PX } from "@xom/protocol/enums";
import Phaser from "phaser";
import { indicatorScale } from "#src/camera/zoom.ts";
import type { RenderMap, RenderZone } from "#src/maps/render-map.ts";
import { DEPTH } from "#src/scene/depth.ts";
import type { WorldColors, ZoneSnapshot } from "#src/state.ts";

const LABEL_FONT = "system-ui, sans-serif";

/** Draws the zones and locked areas of a map and keeps them in step with the live zone state. */
export class ZoneOverlay {
  private readonly shapes: Phaser.GameObjects.Graphics;
  private readonly labels = new Map<string, Phaser.GameObjects.Text>();
  private signature = "";
  private live = new Map<string, ZoneSnapshot>();

  constructor(
    scene: Phaser.Scene,
    private readonly map: RenderMap,
    private readonly colors: WorldColors,
  ) {
    this.shapes = scene.add.graphics().setDepth(DEPTH.floorDecor);
    for (const z of map.zones)
      this.labels.set(
        z.mapKey,
        scene.add
          .text(0, 0, z.name, {
            fontFamily: LABEL_FONT,
            fontSize: "12px",
            resolution: Math.min(2, window.devicePixelRatio || 1),
          })
          .setOrigin(0, 0)
          .setDepth(DEPTH.indicators),
      );
  }

  private colorOf(z: RenderZone, s: ZoneSnapshot | undefined): string {
    if (s?.locked) return this.colors.zoneLocked;
    return (s?.privacy ?? z.privacy) === "private" ? this.colors.zonePrivate : this.colors.zone;
  }

  /** Redraws when the live zones changed, and re-places the labels for camera zoom `zoom`. */
  update(zones: Iterable<ZoneSnapshot>, zoom: number): void {
    this.live = new Map([...zones].map((z) => [z.mapKey, z]));
    const sig = this.map.zones
      .map((z) => {
        const s = this.live.get(z.mapKey);
        return `${z.mapKey}|${s?.name ?? z.name}|${s?.locked ?? false}|${s?.privacy ?? z.privacy}`;
      })
      .join(";");
    if (sig !== this.signature) {
      this.signature = sig;
      this.redraw();
    }
    const k = indicatorScale(zoom);
    for (const z of this.map.zones) {
      const label = this.labels.get(z.mapKey);
      label
        ?.setScale(k)
        .setPosition(Math.round(z.rect.tx * TILE_PX + 6 * k), Math.round(z.rect.ty * TILE_PX + 4 * k));
    }
  }

  private redraw(): void {
    const g = this.shapes.clear();
    const css = (c: string) => Phaser.Display.Color.ValueToColor(c).color;
    g.fillStyle(css(this.colors.area), 0.18);
    for (const a of this.map.areas)
      g.fillRect(a.bounds.tx * TILE_PX, a.bounds.ty * TILE_PX, a.bounds.tw * TILE_PX, a.bounds.th * TILE_PX);
    for (const z of this.map.zones) {
      const s = this.live.get(z.mapKey);
      const locked = s?.locked ?? false;
      const color = css(this.colorOf(z, s));
      const { tx, ty, tw, th } = z.rect;
      g.fillStyle(color, locked ? 0.2 : 0.1);
      g.fillRect(tx * TILE_PX, ty * TILE_PX, tw * TILE_PX, th * TILE_PX);
      g.lineStyle(2, color, 1);
      g.strokeRect(tx * TILE_PX, ty * TILE_PX, tw * TILE_PX, th * TILE_PX);
      this.labels
        .get(z.mapKey)
        ?.setText(`${s?.name ?? z.name}${locked ? " · đã khoá" : ""}`)
        .setColor(this.colorOf(z, s));
    }
  }
}
