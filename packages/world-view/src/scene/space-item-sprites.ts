import { TILE_PX } from "@xom/protocol/enums";
import type Phaser from "phaser";
import { worldAssetUrl } from "#src/assets/asset-url.ts";
import { ART_SCALE } from "#src/maps/render-map.ts";
import { worldDepth } from "#src/scene/depth.ts";
import {
  SPACE_ITEM_ART,
  type SpaceItemArt,
  spaceItemArtOf,
  spaceItemFrame,
  spaceItemSheetPath,
  spaceItemTextureKey,
} from "#src/scene/space-item-art.ts";
import type { SpaceItemSnapshot } from "#src/scene-input.ts";

export function loadSpaceItemArt(scene: Phaser.Scene, assetsUrl: string): void {
  scene.load.crossOrigin = "anonymous";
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

interface Shown {
  sprite: Phaser.GameObjects.Image;
  frame: number;
}

export class SpaceItemSprites {
  private readonly shown = new Map<string, Shown>();

  constructor(private readonly scene: Phaser.Scene) {}

  update(items: readonly SpaceItemSnapshot[], now: number): void {
    const live = new Set<string>();
    for (const item of items) {
      const art = spaceItemArtOf(item.itemKey);
      if (!art || !this.scene.textures.exists(spaceItemTextureKey(item.itemKey))) continue;
      live.add(item.id);
      this.draw(item, art, now);
    }
    for (const [id, entry] of this.shown)
      if (!live.has(id)) {
        entry.sprite.destroy();
        this.shown.delete(id);
      }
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
