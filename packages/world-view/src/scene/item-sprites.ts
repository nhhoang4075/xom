import type Phaser from "phaser";
import type { DoorStates } from "#src/items/door-states.ts";
import {
  ART_SCALE,
  type ItemKind,
  itemSheetFile,
  itemStateColumn,
  itemTextureKey,
  type RenderItem,
  type RenderMap,
} from "#src/maps/render-map.ts";
import { DEPTH, itemDepth } from "#src/scene/depth.ts";
import { ensureShadowTexture, SHADOW_TEXTURE_KEY } from "#src/scene/shadow-texture.ts";

interface DoorSprite {
  sprite: Phaser.GameObjects.Image;
  doorKey: string;
  closedFrame: number;
  openFrame: number;
  open: boolean;
}

export function loadItemSheets(scene: Phaser.Scene, map: RenderMap, assetBase: string): void {
  for (const kind of map.itemKinds)
    scene.load.spritesheet(
      itemTextureKey(map.mapKey, kind.key),
      `${assetBase}/${itemSheetFile(map.mapKey, kind.key)}`,
      {
        frameWidth: kind.frame.w * ART_SCALE,
        frameHeight: kind.frame.h * ART_SCALE,
      },
    );
}

export class ItemSprites {
  readonly missing: number;
  private readonly doorSprites: DoorSprite[] = [];

  constructor(scene: Phaser.Scene, map: RenderMap) {
    ensureShadowTexture(scene);
    const kinds = new Map(map.itemKinds.map((kind) => [kind.key, kind]));
    let missing = 0;
    for (const item of map.items) {
      const key = itemTextureKey(map.mapKey, item.key);
      if (!scene.textures.exists(key)) {
        missing++;
        continue;
      }
      this.addShadow(scene, item);
      this.addSprite(scene, item, key, kinds.get(item.key) as ItemKind);
    }
    this.missing = missing;
  }

  private addShadow(scene: Phaser.Scene, item: RenderItem): void {
    if (!item.shadow) return;
    scene.add
      .image(item.shadow.x, item.shadow.y, SHADOW_TEXTURE_KEY)
      .setDisplaySize(item.shadow.w, item.shadow.h)
      .setDepth(DEPTH.shadows);
  }

  private addSprite(scene: Phaser.Scene, item: RenderItem, textureKey: string, kind: ItemKind): void {
    const sprite = scene.add.image(item.x, item.y, textureKey, 0).setOrigin(0, 1).setDepth(itemDepth(item));
    if (item.doorKey === undefined) return;
    this.doorSprites.push({
      sprite,
      doorKey: item.doorKey,
      closedFrame: itemStateColumn(kind, "default"),
      openFrame: itemStateColumn(kind, "open"),
      open: false,
    });
  }

  update(doors: DoorStates): void {
    for (const door of this.doorSprites) {
      const open = doors.isOpen(door.doorKey);
      if (open === door.open) continue;
      door.open = open;
      door.sprite.setFrame(open ? door.openFrame : door.closedFrame);
    }
  }
}
