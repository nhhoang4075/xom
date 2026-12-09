import { TILE_PX } from "@xom/protocol/enums";
import type Phaser from "phaser";
import { worldAssetUrl } from "#src/assets/asset-url.ts";
import { DoorAnimation } from "#src/items/door-animation.ts";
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
import { floorDepth, itemDepth } from "#src/scene/depth.ts";
import type { DrawBand } from "#src/scene/draw-band.ts";
import { ensureShadowTexture, SHADOW_TEXTURE_KEY } from "#src/scene/shadow-texture.ts";

interface DoorSprite {
  sprite: Phaser.GameObjects.Image;
  doorKey: string;
  openFrame: number;
  animation?: DoorAnimation;
  shownFrame: number;
}

export function loadItemSheets(scene: Phaser.Scene, map: RenderMap, assetsUrl: string): void {
  scene.load.crossOrigin = "anonymous";
  for (const kind of map.itemKinds)
    scene.load.spritesheet(
      itemTextureKey(map.mapKey, kind.key),
      worldAssetUrl(itemSheetFile(map.mapKey, kind.key), assetsUrl),
      {
        frameWidth: kind.frame.w * ART_SCALE,
        frameHeight: kind.frame.h * ART_SCALE,
      },
    );
}

export class ItemSprites {
  readonly missing: number;
  private readonly scene: Phaser.Scene;
  private readonly doorSprites: DoorSprite[] = [];

  constructor(
    scene: Phaser.Scene,
    map: RenderMap,
    private readonly band: DrawBand,
  ) {
    this.scene = scene;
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

  private bandOf(item: RenderItem): number {
    const centre = (item.footprint.tx + item.footprint.tw / 2) * TILE_PX;
    return this.band(centre, item.sortY - 1, item.elevation ?? 0);
  }

  private addShadow(scene: Phaser.Scene, item: RenderItem): void {
    if (!item.shadow) return;
    scene.add
      .image(item.shadow.x, item.shadow.y, SHADOW_TEXTURE_KEY)
      .setDisplaySize(item.shadow.w, item.shadow.h)
      .setDepth(floorDepth(item.shadow.y, item.elevation ?? 0, this.bandOf(item)));
  }

  private addSprite(scene: Phaser.Scene, item: RenderItem, textureKey: string, kind: ItemKind): void {
    const sprite = scene.add
      .image(item.x, item.y, textureKey, 0)
      .setOrigin(0, 1)
      .setDepth(itemDepth(item, this.bandOf(item)));
    if (item.doorKey === undefined) return;
    this.doorSprites.push({
      sprite,
      doorKey: item.doorKey,
      openFrame: itemStateColumn(kind, "open"),
      ...(kind.doorFrames === undefined ? {} : { animation: new DoorAnimation(kind.doorFrames) }),
      shownFrame: 0,
    });
  }

  update(doors: DoorStates): void {
    const now = this.scene.time.now;
    for (const door of this.doorSprites) {
      const frame = this.frameOf(door, doors.isOpen(door.doorKey), now);
      if (frame === door.shownFrame) continue;
      door.shownFrame = frame;
      door.sprite.setFrame(frame);
    }
  }

  private frameOf(door: DoorSprite, open: boolean, now: number): number {
    if (!door.animation) return open ? door.openFrame : 0;
    door.animation.setOpen(open);
    return door.animation.advance(now);
  }
}
