import { TILE_PX } from "@xom/protocol/enums";
import type Phaser from "phaser";
import { worldAssetUrl } from "#src/assets/asset-url.ts";
import { worldDepth } from "#src/scene/depth.ts";
import { RADIO_FRAME_PX, RADIO_TABLE_LIFT_PX, radioFrame } from "#src/scene/radio-frames.ts";
import type { RadioSnapshot } from "#src/scene-input.ts";

const RADIO_SORT_LIFT = 8;
export const RADIO_TEXTURE_KEY = "radio-sheet";
export function loadRadioSheet(scene: Phaser.Scene, assetsUrl: string): void {
  scene.load.crossOrigin = "anonymous";
  scene.load.spritesheet(RADIO_TEXTURE_KEY, worldAssetUrl("team_office/radio.png", assetsUrl), {
    frameWidth: RADIO_FRAME_PX,
    frameHeight: RADIO_FRAME_PX,
  });
}

export class RadioSprite {
  private sprite: Phaser.GameObjects.Image | undefined;
  private shownFrame = -1;

  constructor(private readonly scene: Phaser.Scene) {}

  update(radio: RadioSnapshot | null, now: number): void {
    if (!radio || !this.scene.textures.exists(RADIO_TEXTURE_KEY)) {
      this.sprite?.setVisible(false);
      return;
    }
    const x = radio.tx * TILE_PX;
    const bottom = (radio.ty + 1) * TILE_PX;
    this.sprite ??= this.scene.add
      .image(x, bottom - RADIO_TABLE_LIFT_PX, RADIO_TEXTURE_KEY, 0)
      .setOrigin(0, 1);
    this.sprite
      .setVisible(true)
      .setPosition(x, bottom - RADIO_TABLE_LIFT_PX)
      .setDepth(worldDepth(x + TILE_PX / 2, bottom - RADIO_SORT_LIFT));
    const frame = radioFrame(radio.playing, now);
    if (frame === this.shownFrame) return;
    this.shownFrame = frame;
    this.sprite.setFrame(frame);
  }
}
