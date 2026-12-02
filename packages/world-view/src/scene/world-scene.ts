import type { MapData } from "@xom/core/sim";
import { TILE_PX } from "@xom/protocol/enums";
import Phaser from "phaser";
import { defaultZoom } from "#src/camera/zoom.ts";
import { DoorStates } from "#src/items/door-states.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import { AvatarSprites } from "#src/scene/avatar-sprites.ts";
import { CollisionOverlay } from "#src/scene/collision-overlay.ts";
import { ItemSprites, loadItemSheets } from "#src/scene/item-sprites.ts";
import { addBaseLayers, loadTilesets } from "#src/scene/tile-layers.ts";
import { ZoneOverlay } from "#src/scene/zone-overlay.ts";
import type { AvatarSnapshot, WorldColors, WorldViewSource } from "#src/scene-input.ts";

export interface WorldSceneOptions {
  map: RenderMap;
  collision: MapData;
  source: WorldViewSource;
  colors: WorldColors;
  assetBase: string;
  collisionDebug: boolean;
}

export class WorldScene extends Phaser.Scene {
  private zones!: ZoneOverlay;
  private avatars!: AvatarSprites;
  private items!: ItemSprites;
  private doors!: DoorStates;
  private collisionOverlay!: CollisionOverlay;
  private collisionDebug: boolean;
  private followed: Phaser.GameObjects.GameObject | undefined;

  constructor(private readonly opts: WorldSceneOptions) {
    super("world");
    this.collisionDebug = opts.collisionDebug;
  }

  preload(): void {
    loadTilesets(this, this.opts.map, this.opts.assetBase);
    loadItemSheets(this, this.opts.map, this.opts.assetBase);
  }

  create(): void {
    const { map, colors, collision } = this.opts;
    const origin = -map.pad * TILE_PX;
    const baked = addBaseLayers(this, map);
    if (map.drawn && !baked)
      console.info("world-view: tilesets missing, drawing flat tiles (run `bun run assets:build`)");

    this.items = new ItemSprites(this, map);
    if (this.items.missing > 0)
      console.info(
        `world-view: ${this.items.missing} of ${map.items.length} items have no sheet, not drawn (run \`bun run assets:build\`)`,
      );
    this.doors = new DoorStates(collision.doors ?? []);
    this.collisionOverlay = new CollisionOverlay(this, collision, this.doors, map.hitbox);
    this.collisionOverlay.setVisible(this.collisionDebug);

    this.zones = new ZoneOverlay(this, map, colors);
    this.avatars = new AvatarSprites(this, colors, this.opts.assetBase);

    const cam = this.cameras.main;
    cam.setBackgroundColor(map.outside);
    cam.setBounds(origin, origin, (map.width + 2 * map.pad) * TILE_PX, (map.height + 2 * map.pad) * TILE_PX);
    cam.centerOn((map.width * TILE_PX) / 2, (map.height * TILE_PX) / 2);
    cam.setZoom(defaultZoom(this.scale.width));
    this.scale.on(Phaser.Scale.Events.RESIZE, () => {
      cam.setZoom(defaultZoom(this.scale.width));
      if (this.followed) this.follow(this.followed);
    });
  }

  setCollisionDebug(visible: boolean): void {
    this.collisionDebug = visible;
    this.collisionOverlay?.setVisible(visible);
  }

  toggleCollisionDebug(): boolean {
    this.setCollisionDebug(!this.collisionDebug);
    return this.collisionDebug;
  }

  private follow(target: Phaser.GameObjects.GameObject): void {
    const cam = this.cameras.main;
    cam.startFollow(target, true, 1, 1, cam.width % 2 === 0 ? 0 : -0.5, cam.height % 2 === 0 ? 0 : -0.5);
  }

  override update(): void {
    const cam = this.cameras.main;
    const { source } = this.opts;
    const avatars: AvatarSnapshot[] = [...source.avatars(performance.now())];
    this.avatars.update(avatars, performance.now(), cam.zoom);
    this.zones.update(source.zones(), cam.zoom);
    this.doors.follow(avatars);
    this.items.update(this.doors);
    this.collisionOverlay.update(avatars);
    const self = this.avatars.selfSprite();
    if (self !== this.followed) {
      this.followed = self;
      if (self) this.follow(self);
      else cam.stopFollow();
    }
  }
}
