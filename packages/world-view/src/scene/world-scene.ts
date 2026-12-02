/** The one scene of the world view: base layers, zones, placeholder avatars, camera follow. Reads state, never writes it. */

import { TILE_PX } from "@xom/protocol/enums";
import Phaser from "phaser";
import { defaultZoom } from "#src/camera/zoom.ts";
import type { RenderMap, SheetKey } from "#src/maps/render-map.ts";
import { AvatarPlaceholders } from "#src/scene/avatar-placeholders.ts";
import { drawBaseLayers, type Sheets } from "#src/scene/base-layers.ts";
import { DEPTH } from "#src/scene/depth.ts";
import { ZoneOverlay } from "#src/scene/zone-overlay.ts";
import type { WorldColors, WorldViewSource } from "#src/state.ts";

const SHEET_KEYS: readonly SheetKey[] = ["floors", "shadows", "walls", "borders"];

/** Inputs of the scene. */
export interface WorldSceneOptions {
  map: RenderMap;
  source: WorldViewSource;
  colors: WorldColors;
  /** URL prefix of the exported sheets (`<assetBase>/floors.png` ...). */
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
    // A missing sheet (fresh clone, CI) only fires `loaderror`; the map then falls back to flat tiles.
    for (const key of SHEET_KEYS) this.load.image(`sheet-${key}`, `${this.opts.assetBase}/${key}.png`);
  }

  create(): void {
    const { map, colors } = this.opts;
    const sheets: Sheets = {};
    for (const key of SHEET_KEYS)
      if (this.textures.exists(`sheet-${key}`))
        sheets[key] = this.textures.get(`sheet-${key}`).getSourceImage() as HTMLImageElement;
    if (SHEET_KEYS.some((k) => !sheets[k]))
      console.info("world-view: sheets missing, drawing flat tiles (run `bun run assets:build`)");

    const layers = drawBaseLayers(map, sheets);
    const origin = -map.pad * TILE_PX;
    const place = (name: keyof typeof layers, depth: number) => {
      const key = `layer-${name}`;
      this.textures.addCanvas(key, layers[name]);
      this.add.image(origin, origin, key).setOrigin(0, 0).setDepth(depth);
    };
    place("floor", DEPTH.floor);
    place("shadows", DEPTH.shadows);
    place("walls", DEPTH.walls);

    this.zones = new ZoneOverlay(this, map, colors);
    this.avatars = new AvatarPlaceholders(this, colors);

    const cam = this.cameras.main;
    cam.setBackgroundColor(map.outside);
    cam.setBounds(origin, origin, (map.width + 2 * map.pad) * TILE_PX, (map.height + 2 * map.pad) * TILE_PX);
    cam.centerOn((map.width * TILE_PX) / 2, (map.height * TILE_PX) / 2);
    cam.setZoom(defaultZoom(this.scale.width));
    this.scale.on(Phaser.Scale.Events.RESIZE, () => cam.setZoom(defaultZoom(this.scale.width)));
  }

  override update(): void {
    const cam = this.cameras.main;
    const { source } = this.opts;
    this.avatars.update(source.avatars(performance.now()), cam.zoom);
    this.zones.update(source.zones(), cam.zoom);
    const self = this.avatars.selfBody();
    if (self !== this.followed) {
      this.followed = self;
      if (self) cam.startFollow(self, true);
      else cam.stopFollow();
    }
  }
}
