/** The one scene of the world view: base layers, zones, placeholder avatars, camera follow. Reads state, never writes it. */

import { TILE_PX } from "@xom/protocol/enums";
import Phaser from "phaser";
import { defaultZoom } from "#src/camera/zoom.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import { AvatarPlaceholders } from "#src/scene/avatar-placeholders.ts";
import { addBaseLayers, loadTilesets } from "#src/scene/tile-layers.ts";
import { ZoneOverlay } from "#src/scene/zone-overlay.ts";
import type { WorldColors, WorldViewSource } from "#src/state.ts";

/** Inputs of the scene. */
export interface WorldSceneOptions {
  map: RenderMap;
  source: WorldViewSource;
  colors: WorldColors;
  /** URL prefix of the baked tilesets (`<assetBase>/team_office-floor.png` ...). */
  assetBase: string;
}

export class WorldScene extends Phaser.Scene {
  private zones!: ZoneOverlay;
  private avatars!: AvatarPlaceholders;
  private followed: Phaser.GameObjects.GameObject | undefined;

  constructor(private readonly opts: WorldSceneOptions) {
    super("world");
  }

  preload(): void {
    loadTilesets(this, this.opts.map, this.opts.assetBase);
  }

  create(): void {
    const { map, colors } = this.opts;
    const origin = -map.pad * TILE_PX;
    const baked = addBaseLayers(this, map);
    if (map.drawn && !baked)
      console.info("world-view: tilesets missing, drawing flat tiles (run `bun run assets:build`)");

    this.zones = new ZoneOverlay(this, map, colors);
    this.avatars = new AvatarPlaceholders(this, colors);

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

  /**
   * Follows `target` with whole-pixel camera scroll (spec/12 §3.1: `startFollow(avatar, true)`). The camera centres the target at
   * half the viewport size, so an odd width or height would leave the scroll on a half pixel; `TilemapGPULayer` does not round
   * its quads, so tile rows then render with 1 px breaks while the camera moves. The follow offset removes the half pixel.
   */
  private follow(target: Phaser.GameObjects.GameObject): void {
    const cam = this.cameras.main;
    cam.startFollow(target, true, 1, 1, cam.width % 2 === 0 ? 0 : -0.5, cam.height % 2 === 0 ? 0 : -0.5);
  }

  override update(): void {
    const cam = this.cameras.main;
    const { source } = this.opts;
    this.avatars.update(source.avatars(performance.now()), cam.zoom);
    this.zones.update(source.zones(), cam.zoom);
    const self = this.avatars.selfBody();
    if (self !== this.followed) {
      this.followed = self;
      if (self) this.follow(self);
      else cam.stopFollow();
    }
  }
}
