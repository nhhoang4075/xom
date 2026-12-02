/**
 * Placeholder avatars until layered sprites exist (PR 3): a box whose bottom-middle is the foot point, a facing dot and a name.
 * Depth is `1000 + y` (spec/12 §5); the name is a constant-size map indicator.
 */
import Phaser from "phaser";
import { placeholderColor } from "#src/avatar/placeholder-color.ts";
import { indicatorScale } from "#src/camera/zoom.ts";
import { DEPTH, worldDepth } from "#src/scene/depth.ts";
import type { AvatarSnapshot, WorldColors } from "#src/state.ts";

const BODY_W = 24;
const BODY_H = 44;
const FACING: Record<AvatarSnapshot["dir"], readonly [number, number]> = {
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
};

interface Placeholder {
  body: Phaser.GameObjects.Rectangle;
  tick: Phaser.GameObjects.Arc;
  name: Phaser.GameObjects.Text;
}

/** Keeps one placeholder per avatar in step with the snapshots. */
export class AvatarPlaceholders {
  private readonly items = new Map<number, Placeholder>();
  private self: number | undefined;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly colors: WorldColors,
  ) {}

  /** The body of the viewer's avatar (the camera follow target), or `undefined` before it joined. */
  selfBody(): Phaser.GameObjects.Rectangle | undefined {
    return this.self !== undefined ? this.items.get(this.self)?.body : undefined;
  }
  /** Applies `avatars` (positions are foot midpoints in world px) and camera zoom `zoom`. */
  update(avatars: Iterable<AvatarSnapshot>, zoom: number): void {
    const seen = new Set<number>();
    this.self = undefined;
    const k = indicatorScale(zoom);
    for (const a of avatars) {
      seen.add(a.shortId);
      if (a.isSelf) this.self = a.shortId;
      let p = this.items.get(a.shortId);
      if (!p) {
        p = this.create(a);
        this.items.set(a.shortId, p);
      }
      const x = Math.round(a.x);
      const y = Math.round(a.y);
      const [fx, fy] = FACING[a.dir];
      p.body.setPosition(x, y).setDepth(worldDepth(x, y));
      p.tick.setPosition(x + fx * 7, y - BODY_H / 2 + fy * 7).setDepth(worldDepth(x, y) + 0.001);
      p.name
        .setText(a.displayName)
        .setScale(k)
        .setPosition(x, y + 3 * k)
        .setDepth(DEPTH.indicators + (a.isSelf ? 1 : 0));
    }
    for (const [id, p] of this.items)
      if (!seen.has(id)) {
        p.body.destroy();
        p.tick.destroy();
        p.name.destroy();
        this.items.delete(id);
      }
  }

  private create(a: AvatarSnapshot): Placeholder {
    const body = this.scene.add.rectangle(0, 0, BODY_W, BODY_H, placeholderColor(a.userId)).setOrigin(0.5, 1);
    if (a.isSelf) body.setStrokeStyle(3, Phaser.Display.Color.ValueToColor(this.colors.self).color);
    const tick = this.scene.add.circle(0, 0, 3, 0xffffff);
    const name = this.scene.add
      .text(0, 0, a.displayName, {
        fontFamily: "system-ui, sans-serif",
        fontSize: "12px",
        color: this.colors.text,
        resolution: Math.min(2, window.devicePixelRatio || 1),
      })
      .setOrigin(0.5, 0);
    return { body, tick, name };
  }
}
