import type Phaser from "phaser";
import { indicatorScale } from "#src/camera/zoom.ts";
import { DEPTH } from "./depth.ts";
import { prefersReducedMotion } from "./reduced-motion.ts";

const BURSTS = [
  { delay: 0, x: 0, y: -0.22, color: 0xffbd38 },
  { delay: 230, x: -0.2, y: -0.11, color: 0x9360ff },
  { delay: 440, x: 0.2, y: -0.15, color: 0x18c8ad },
] as const;
const BURST_MS = 980;
const SPARKS = 20;
const DURATION_MS = Math.max(...BURSTS.map((burst) => burst.delay)) + BURST_MS;

export class AreaFireworks {
  private layer?: Phaser.GameObjects.Graphics;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly reducedMotion = prefersReducedMotion,
  ) {}

  update(at: number | null, now: number): void {
    if (at === null || now - at >= DURATION_MS || this.reducedMotion()) {
      this.layer?.destroy();
      this.layer = undefined;
      return;
    }

    const { width, height, zoom } = this.scene.cameras.main;
    this.layer ??= this.scene.add.graphics().setScrollFactor(0).setDepth(DEPTH.indicators);
    const g = this.layer;
    g.clear()
      .setPosition(width / 2, height / 2)
      .setScale(indicatorScale(zoom));
    const radius = Math.min(94, width * 0.19, height * 0.2);
    for (const burst of BURSTS) {
      const age = (now - at - burst.delay) / BURST_MS;
      if (age < 0 || age >= 1) continue;
      const alpha = 1 - age ** 3;
      for (let i = 0; i < SPARKS; i++) {
        const angle = (i * 2 * Math.PI) / SPARKS;
        const length = radius * (i % 2 === 0 ? 1 : 0.72);
        const dx = Math.cos(angle) * length;
        const dy = Math.sin(angle) * length;
        for (let trail = 2; trail >= 0; trail--) {
          const t = age - 0.04 * trail;
          if (t < 0) continue;
          const distance = 1 - (1 - t) ** 3;
          const x = Math.round(width * burst.x + dx * distance);
          const y = Math.round(height * burst.y + dy * distance + radius * 0.65 * t * t);
          const size = 6 - trail * 2;
          g.fillStyle(burst.color, alpha / (1 + trail)).fillRect(x - size / 2, y - size / 2, size, size);
          if (trail === 0) g.fillStyle(0xffffff, alpha).fillRect(x - 1, y - 1, 2, 2);
        }
      }
    }
  }
}
