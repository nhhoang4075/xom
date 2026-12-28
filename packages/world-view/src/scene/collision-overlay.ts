import { PROXIMITY_OFF_TILES, PROXIMITY_ON_TILES } from "@xom/core/rules/proximity";
import { type MapData, obstacleBlocks, type PlacedShape, TILE_PX, type TileRect } from "@xom/core/sim";
import type Phaser from "phaser";
import type { DoorStates } from "#src/items/door-states.ts";
import type { WorldPoint } from "#src/items/item-geometry.ts";
import { DEPTH } from "#src/scene/depth.ts";
import type { DebugShapes } from "#src/scene-input.ts";

const BLOCKING = { color: 0xff3b3b, fill: 0.3, line: 0.95 } as const;
const TRIGGER = { color: 0x2fcf6a, fill: 0.08, line: 0.9 } as const;
const FOOT_BOX = { color: 0x33c6ff, fill: 0.15, line: 1 } as const;
const AREA_LOCK = { color: 0xffa31a, fill: 0.12, line: 0.9 } as const;
const AREA_GATE = { color: 0xffa31a, fill: 0.4, line: 1 } as const;
const ZONE_EDGE = { color: 0xb36bff, fill: 0, line: 0.9 } as const;

const BODY_CENTRE_ABOVE_FEET_PX = 26;
const HEAR_ON = { color: 0xffd400, fill: 0.1, line: 1 } as const;
const HEAR_OFF = { color: 0xffd400, fill: 0, line: 0.5 } as const;

type Style = { color: number; fill: number; line: number };
type DebugAvatar = WorldPoint & { isSelf: boolean; zoneId: string | null };

function drawShape(g: Phaser.GameObjects.Graphics, shape: PlacedShape, style: Style): void {
  g.fillStyle(style.color, style.fill);
  g.lineStyle(1, style.color, style.line);
  switch (shape.type) {
    case "rect":
      g.fillRect(shape.x, shape.y, shape.w, shape.h);
      g.strokeRect(shape.x, shape.y, shape.w, shape.h);
      return;
    case "circle":
      g.fillCircle(shape.x, shape.y, shape.r);
      g.strokeCircle(shape.x, shape.y, shape.r);
      return;
    case "poly": {
      const [first, ...rest] = shape.points;
      if (!first) return;
      g.beginPath();
      g.moveTo(first[0], first[1]);
      for (const [x, y] of rest) g.lineTo(x, y);
      g.closePath();
      g.fillPath();
      g.strokePath();
      return;
    }
  }
}

const tileRectShape = (r: TileRect): PlacedShape => ({
  type: "rect",
  x: r.tx * TILE_PX,
  y: r.ty * TILE_PX,
  w: r.tw * TILE_PX,
  h: r.th * TILE_PX,
});

export class CollisionOverlay {
  private readonly layout: Phaser.GameObjects.Graphics;
  private readonly feet: Phaser.GameObjects.Graphics;
  private shown = false;
  private signature = "";

  constructor(
    scene: Phaser.Scene,
    private readonly collision: MapData,
    private readonly doors: DoorStates,
    private readonly hitbox: { w: number; h: number },
  ) {
    this.layout = scene.add.graphics().setDepth(DEPTH.collisionDebug).setVisible(false);
    this.feet = scene.add
      .graphics()
      .setDepth(DEPTH.collisionDebug + 1)
      .setVisible(false);
  }

  setVisible(visible: boolean): void {
    this.shown = visible;
    this.signature = "";
    this.layout.setVisible(visible);
    this.feet.setVisible(visible);
    if (!visible) {
      this.layout.clear();
      this.feet.clear();
    }
  }

  update(avatars: readonly DebugAvatar[], items?: () => DebugShapes): void {
    if (!this.shown) return;
    const signature = this.doors.signature();
    if (signature !== this.signature) {
      this.signature = signature;
      this.redrawLayout();
    }
    this.feet.clear();
    const placed = items?.();
    for (const shape of placed?.blocking ?? []) drawShape(this.feet, shape, BLOCKING);
    for (const shape of placed?.triggers ?? []) drawShape(this.feet, shape, TRIGGER);
    const self = avatars.find((avatar) => avatar.isSelf);
    if (self) this.drawMediaRange(self);
    for (const p of avatars)
      drawShape(
        this.feet,
        {
          type: "rect",
          x: p.x - this.hitbox.w / 2,
          y: p.y - this.hitbox.h,
          w: this.hitbox.w,
          h: this.hitbox.h,
        },
        FOOT_BOX,
      );
  }

  private drawMediaRange(self: DebugAvatar): void {
    if (self.zoneId === null) {
      for (const [tiles, style] of [
        [PROXIMITY_ON_TILES, HEAR_ON],
        [PROXIMITY_OFF_TILES, HEAR_OFF],
      ] as const)
        drawShape(
          this.feet,
          { type: "circle", x: self.x, y: self.y - BODY_CENTRE_ABOVE_FEET_PX, r: tiles * TILE_PX },
          style,
        );
      return;
    }
    for (const zone of this.collision.zones) {
      const rect = tileRectShape(zone.rect);
      if (rect.type !== "rect") continue;
      const inside =
        self.x >= rect.x && self.x < rect.x + rect.w && self.y > rect.y && self.y <= rect.y + rect.h;
      if (inside) drawShape(this.feet, rect, HEAR_ON);
    }
  }

  private redrawLayout(): void {
    this.layout.clear();
    for (const zone of this.collision.zones) drawShape(this.layout, tileRectShape(zone.rect), ZONE_EDGE);
    for (const area of this.collision.areas) {
      if (area.unlocked) continue;
      drawShape(this.layout, tileRectShape(area.bounds), AREA_LOCK);
      for (const gate of area.gates) drawShape(this.layout, tileRectShape(gate), AREA_GATE);
    }
    for (const obstacle of this.collision.obstacles ?? [])
      if (obstacleBlocks(obstacle, (key) => this.doors.isOpen(key)))
        drawShape(this.layout, obstacle.shape, BLOCKING);
    for (const door of this.collision.doors ?? [])
      for (const shape of door.triggers) drawShape(this.layout, shape, TRIGGER);
    for (const interactable of this.collision.interactables ?? [])
      for (const shape of interactable.shapes) drawShape(this.layout, shape, TRIGGER);
  }
}
