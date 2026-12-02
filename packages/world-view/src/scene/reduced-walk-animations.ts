import type Phaser from "phaser";
import { MID_WALK_FPS, reducedWalkFrames, reducedWalkKey } from "#src/avatar/level-animation.ts";
import { ANIMATIONS } from "#src/look/animations.ts";

const DIRECTIONS = ANIMATIONS.walk.directions;

export function publishReducedWalk(scene: Phaser.Scene, lookKey: string): void {
  for (const direction of DIRECTIONS)
    scene.anims.create({
      key: reducedWalkKey(lookKey, direction),
      frames: scene.anims.generateFrameNumbers(lookKey, { frames: reducedWalkFrames(direction) }),
      frameRate: MID_WALK_FPS,
      repeat: -1,
    });
}

export function retireReducedWalk(scene: Phaser.Scene, lookKey: string): void {
  for (const direction of DIRECTIONS) scene.anims.remove(reducedWalkKey(lookKey, direction));
}
