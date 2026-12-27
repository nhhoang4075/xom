import type { MapDoor } from "@xom/core/sim";
import type Phaser from "phaser";
import { worldAssetUrl } from "#src/assets/asset-url.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import { WALL_DECOR_LIFT, worldDepth } from "#src/scene/depth.ts";
import { lockSignPoints } from "#src/scene/lock-sign-points.ts";
import { LOCK_SIGN_SOURCES } from "#src/scene/space-item-sources.ts";
import type { ZoneSnapshot } from "#src/scene-input.ts";

export function loadLockSignArt(scene: Phaser.Scene, assetsUrl?: string): void {
  for (const key of Object.keys(LOCK_SIGN_SOURCES))
    scene.load.image(key, worldAssetUrl(`art/${key}.png`, assetsUrl));
}

export class LockSigns {
  private readonly signs: { mapKey: string; image: Phaser.GameObjects.Image }[];

  constructor(scene: Phaser.Scene, map: RenderMap, doors: readonly MapDoor[]) {
    this.signs = lockSignPoints(map, doors)
      .filter(() => Object.keys(LOCK_SIGN_SOURCES).every((key) => scene.textures.exists(key)))
      .map(({ mapKey, x, y, floor }) => ({
        mapKey,
        image: scene.add.image(x, y, "lock_sign_open").setDepth(worldDepth(x, floor, 1) + WALL_DECOR_LIFT),
      }));
  }

  update(zones: Iterable<ZoneSnapshot>): void {
    const locked = new Set<string>();
    for (const zone of zones) if (zone.locked) locked.add(zone.mapKey);
    for (const { mapKey, image } of this.signs)
      image.setTexture(locked.has(mapKey) ? "lock_sign_closed" : "lock_sign_open");
  }
}
