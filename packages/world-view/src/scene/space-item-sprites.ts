import { TILE_PX } from "@xom/protocol/enums";
import type Phaser from "phaser";
import { worldAssetUrl } from "#src/assets/asset-url.ts";
import { ART_SCALE } from "#src/maps/render-map.ts";
import { DEPTH, WALL_DECOR_LIFT, worldDepth } from "#src/scene/depth.ts";
import { ensureShadowTexture, SHADOW_TEXTURE_KEY } from "#src/scene/shadow-texture.ts";
import {
  SPACE_ITEM_ART,
  type SpaceItemArt,
  spaceItemArtOf,
  spaceItemFrame,
  spaceItemSheetPath,
  spaceItemTextureKey,
  standingArt,
} from "#src/scene/space-item-art.ts";
import type { SpaceItemSnapshot } from "#src/scene-input.ts";

export function loadSpaceItemArt(scene: Phaser.Scene, assetsUrl: string): void {
  scene.load.crossOrigin = "anonymous";
  for (const art of SPACE_ITEM_ART)
    scene.load.spritesheet(
      spaceItemTextureKey(art.itemKey),
      worldAssetUrl(spaceItemSheetPath(art.itemKey), assetsUrl),
      {
        frameWidth: art.frame.w * ART_SCALE,
        frameHeight: art.frame.h * ART_SCALE,
      },
    );
}

interface Shown {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image | null;
  frame: number;
}

const SHADOW_LIFT_PX = 5;

function depthOf(art: SpaceItemArt, item: SpaceItemSnapshot): number {
  const x = item.tx * TILE_PX;
  const line = item.ty * TILE_PX + art.sortOffsetPx;
  switch (art.group) {
    case "floor-decor":
      return DEPTH.floorDecor;
    case "wall-decor":
      return worldDepth(x, line, art.layer) + WALL_DECOR_LIFT;
    case "sorted":
      return worldDepth(x + TILE_PX / 2, line, art.layer);
  }
}

export class SpaceItemSprites {
  private readonly shown = new Map<string, Shown>();

  constructor(private readonly scene: Phaser.Scene) {
    ensureShadowTexture(scene);
  }

  update(items: readonly SpaceItemSnapshot[], now: number): void {
    const live = new Set<string>();
    for (const item of items) {
      const art = spaceItemArtOf(item.itemKey);
      if (!art || !this.scene.textures.exists(spaceItemTextureKey(item.itemKey))) continue;
      live.add(item.id);
      this.draw(item, standingArt(art, item.builtin), now);
    }
    for (const [id, entry] of this.shown)
      if (!live.has(id)) {
        entry.sprite.destroy();
        entry.shadow?.destroy();
        this.shown.delete(id);
      }
  }

  private draw(item: SpaceItemSnapshot, art: SpaceItemArt, now: number): void {
    const x = item.tx * TILE_PX;
    const bottom = (item.ty + 1) * TILE_PX;
    const frame = spaceItemFrame(art, item.active, now, item.dir);
    let entry = this.shown.get(item.id);
    if (!entry) {
      entry = {
        sprite: this.scene.add.image(x, bottom, spaceItemTextureKey(item.itemKey), frame).setOrigin(0, 1),
        shadow: art.shadow
          ? this.scene.add
              .image(x, bottom, SHADOW_TEXTURE_KEY)
              .setDisplaySize(art.shadow.w, art.shadow.h)
              .setDepth(DEPTH.shadows)
          : null,
        frame,
      };
      this.shown.set(item.id, entry);
    }
    entry.sprite.setPosition(x + art.offsetPx, bottom - art.liftPx).setDepth(depthOf(art, item));
    entry.shadow?.setPosition(x + art.offsetPx + (art.frame.w * ART_SCALE) / 2, bottom - SHADOW_LIFT_PX);
    if (frame === entry.frame) return;
    entry.frame = frame;
    entry.sprite.setFrame(frame);
  }
}
