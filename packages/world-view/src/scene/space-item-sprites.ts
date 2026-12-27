import { getFurniture } from "@xom/core/catalog/items";
import { wallItemHeight } from "@xom/core/rules/item-placement";
import { TILE_PX } from "@xom/protocol/enums";
import type Phaser from "phaser";
import { worldAssetUrl } from "#src/assets/asset-url.ts";
import { ART_SCALE } from "#src/maps/render-map.ts";
import { DEPTH, worldDepth } from "#src/scene/depth.ts";
import {
  SPACE_ITEM_ART,
  type SpaceItemArt,
  spaceItemArtOf,
  spaceItemFrame,
  spaceItemSheetPath,
  spaceItemTextureKey,
} from "#src/scene/space-item-art.ts";
import { spaceItemLayout } from "#src/scene/space-item-layout.ts";
import { SPACE_ITEM_LOOPS, SPACE_ITEM_SOURCES } from "#src/scene/space-item-sources.ts";
import type { SpaceItemSnapshot } from "#src/scene-input.ts";

export function loadSpaceItemArt(scene: Phaser.Scene, assetsUrl: string): void {
  scene.load.crossOrigin = "anonymous";
  for (const itemKey of Object.keys(SPACE_ITEM_SOURCES)) {
    const url = worldAssetUrl(spaceItemSheetPath(itemKey), assetsUrl);
    const loop = SPACE_ITEM_LOOPS[itemKey];
    if (loop)
      scene.load.spritesheet(spaceItemTextureKey(itemKey), url, {
        frameWidth: loop.frameW * ART_SCALE,
        frameHeight: loop.frameH * ART_SCALE,
      });
    else scene.load.image(spaceItemTextureKey(itemKey), url);
  }
  for (const art of SPACE_ITEM_ART)
    scene.load.spritesheet(
      spaceItemTextureKey(art.itemKey),
      worldAssetUrl(spaceItemSheetPath(art.itemKey), assetsUrl),
      {
        frameWidth: art.artPx * ART_SCALE,
        frameHeight: art.artPx * ART_SCALE,
      },
    );
}

const PREVIEW_ALLOWED = 0x2f9e5b;
const PREVIEW_BLOCKED = 0xd9483b;
const EDITABLE_OUTLINE = 0x3d53d3;

function footprintRect(item: SpaceItemSnapshot) {
  const size = getFurniture(item.itemKey)?.footprint;
  if (!size) return undefined;
  const wallHeight = wallItemHeight(item.itemKey);
  const height = (wallHeight ?? size.h) * TILE_PX;
  return {
    x: item.tx * TILE_PX,
    y: (wallHeight === undefined ? item.ty + 1 : item.ty) * TILE_PX - height,
    width: size.w * TILE_PX,
    height,
  };
}

interface Shown {
  sprite: Phaser.GameObjects.Image;
  frame: number;
}

export class SpaceItemSprites {
  private readonly shown = new Map<string, Shown>();

  private footprint: Phaser.GameObjects.Graphics | undefined;

  private outlines: Phaser.GameObjects.Graphics | undefined;

  constructor(private readonly scene: Phaser.Scene) {}

  update(items: readonly SpaceItemSnapshot[], now: number): void {
    this.footprint?.setVisible(items.some((item) => item.preview));
    this.outline(items);
    const live = new Set<string>();
    for (const item of items) {
      if (!this.scene.textures.exists(spaceItemTextureKey(item.itemKey))) continue;
      const art = spaceItemArtOf(item.itemKey);
      if (art) this.draw(item, art, now);
      else if (!this.place(item, now)) continue;
      live.add(item.id);
      if (item.preview) this.highlight(item, item.preview === "ok");
    }
    for (const [id, entry] of this.shown)
      if (!live.has(id)) {
        entry.sprite.destroy();
        this.shown.delete(id);
      }
  }

  private outline(items: readonly SpaceItemSnapshot[]): void {
    const editable = items.filter((item) => item.editable);
    if (editable.length === 0 && !this.outlines) return;
    this.outlines ??= this.scene.add.graphics().setDepth(DEPTH.indicators - 3);
    this.outlines.clear().lineStyle(2, EDITABLE_OUTLINE);
    for (const item of editable) {
      const rect = footprintRect(item);
      if (rect) this.outlines.strokeRect(rect.x, rect.y, rect.width, rect.height);
    }
  }

  private highlight(item: SpaceItemSnapshot, allowed: boolean): void {
    const rect = footprintRect(item);
    const entry = this.shown.get(item.id);
    if (!rect || !entry) return;
    const color = allowed ? PREVIEW_ALLOWED : PREVIEW_BLOCKED;
    this.footprint ??= this.scene.add.graphics().setDepth(DEPTH.indicators - 2);
    this.footprint
      .clear()
      .fillStyle(color, 0.35)
      .fillRect(rect.x, rect.y, rect.width, rect.height)
      .lineStyle(2, color)
      .strokeRect(rect.x, rect.y, rect.width, rect.height);
    entry.sprite.setAlpha(0.75).setDepth(DEPTH.indicators - 1);
  }

  private place(item: SpaceItemSnapshot, now: number): boolean {
    const layout = spaceItemLayout(item.itemKey, item.tx, item.ty);
    if (!layout) return false;
    let entry = this.shown.get(item.id);
    if (!entry) {
      entry = { sprite: this.scene.add.image(0, 0, spaceItemTextureKey(item.itemKey)), frame: 0 };
      this.shown.set(item.id, entry);
    }
    entry.sprite.setOrigin(0.5, layout.originY).setPosition(layout.x, layout.y).setDepth(layout.depth);
    const loop = SPACE_ITEM_LOOPS[item.itemKey];
    const frame = loop ? Math.floor(now / loop.frameMs) % loop.frames : entry.frame;
    if (frame !== entry.frame) {
      entry.frame = frame;
      entry.sprite.setFrame(frame);
    }
    return true;
  }

  private draw(item: SpaceItemSnapshot, art: SpaceItemArt, now: number): void {
    const x = item.tx * TILE_PX;
    const bottom = (item.ty + 1) * TILE_PX;
    let entry = this.shown.get(item.id);
    if (!entry) {
      entry = {
        sprite: this.scene.add
          .image(x, bottom, spaceItemTextureKey(item.itemKey), art.restFrame)
          .setOrigin(0, 1),
        frame: art.restFrame,
      };
      this.shown.set(item.id, entry);
    }
    entry.sprite
      .setPosition(x, bottom - art.liftPx)
      .setDepth(worldDepth(x + TILE_PX / 2, item.ty * TILE_PX + art.sortOffsetPx, art.layer));
    const frame = spaceItemFrame(art, item.active, now);
    if (frame === entry.frame) return;
    entry.frame = frame;
    entry.sprite.setFrame(frame);
  }
}
