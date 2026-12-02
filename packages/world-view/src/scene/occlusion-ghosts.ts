import Phaser from "phaser";
import { OCCLUSION_ALPHA, OCCLUSION_TINT, occludedAvatars } from "#src/avatar/occlusion.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import { DEPTH } from "#src/scene/depth.ts";

export class OcclusionGhosts {
  private readonly ghosts: Phaser.GameObjects.Sprite[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly map: RenderMap,
  ) {}

  update(subjects: readonly Phaser.GameObjects.Sprite[]): void {
    const shown = occludedAvatars(
      subjects.filter((sprite) => sprite.visible),
      this.map.over,
      this.map.pad,
    );
    for (const [i, sprite] of shown.entries()) this.show(i, sprite);
    for (let i = shown.length; i < this.ghosts.length; i++) this.ghosts[i]?.setVisible(false);
  }

  private show(index: number, source: Phaser.GameObjects.Sprite): void {
    const ghost = this.ghosts[index] ?? this.create(index, source);
    ghost.setVisible(true).setPosition(source.x, source.y);
    if (ghost.frame !== source.frame) ghost.setTexture(source.texture.key, source.frame.name);
  }

  private create(index: number, source: Phaser.GameObjects.Sprite): Phaser.GameObjects.Sprite {
    const ghost = this.scene.add
      .sprite(source.x, source.y, source.texture.key, source.frame.name)
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.occludedAvatar)
      .setAlpha(OCCLUSION_ALPHA)
      .setTint(OCCLUSION_TINT)
      .setTintMode(Phaser.TintModes.FILL);
    this.ghosts[index] = ghost;
    return ghost;
  }
}
