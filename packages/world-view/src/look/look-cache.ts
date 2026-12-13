import type { Look } from "@xom/protocol";
import { type BakeSurface, LookBaker } from "#src/look/bake.ts";
import { BAKES_PER_FRAME, type BakeOutcome, BakeQueue } from "#src/look/bake-queue.ts";
import { bakeGreyDefault } from "#src/look/grey-default.ts";
import { type LayerDraw, layerPlan } from "#src/look/layer-plan.ts";
import type { SheetLibrary } from "#src/look/sheet-library.ts";
import { TEXTURE_IDLE_MS, TextureRegistry } from "#src/look/texture-registry.ts";

export const DEFAULT_LOOK_KEY = "look:default";

export interface LookCacheDeps {
  createSurface(width: number, height: number): BakeSurface;
  sheets: SheetLibrary;
  publish(key: string, surface: BakeSurface): void;
  retire(key: string): void;
  report(message: string): void;
}

type LookState = "queued" | "ready" | "failed";

export class LookCache {
  private readonly baker: LookBaker;
  private readonly queue = new BakeQueue<LayerDraw[]>(BAKES_PER_FRAME);
  private readonly registry: TextureRegistry;
  private readonly states = new Map<string, LookState>();
  private readonly missing = new Set<string>();

  constructor(private readonly deps: LookCacheDeps) {
    this.baker = new LookBaker({
      createSurface: (width, height) => deps.createSurface(width, height),
      sheet: (file) => deps.sheets.image(file),
    });
    this.registry = new TextureRegistry(TEXTURE_IDLE_MS, (key) => {
      this.states.delete(key);
      deps.retire(key);
    });
    deps.publish(
      DEFAULT_LOOK_KEY,
      bakeGreyDefault((width, height) => deps.createSurface(width, height)),
    );
  }

  textureFor(key: string, look: Look): string {
    const state = this.states.get(key);
    if (state === "ready") return key;
    if (state === undefined) {
      const plan = layerPlan(look);
      for (const draw of plan) this.deps.sheets.request(draw.file);
      this.states.set(key, "queued");
      this.queue.enqueue(key, plan);
    }
    return DEFAULT_LOOK_KEY;
  }

  isWaiting(key: string): boolean {
    const state = this.states.get(key);
    return state === undefined || state === "queued";
  }

  acquire(key: string): void {
    this.registry.acquire(key);
  }

  release(key: string, now: number): void {
    this.registry.release(key, now);
  }

  refs(key: string): number {
    return this.registry.refs(key);
  }

  step(now: number): void {
    this.queue.drain((key, plan) => this.attempt(key, plan, now));
    this.registry.sweep(now);
  }

  private attempt(key: string, plan: readonly LayerDraw[], now: number): BakeOutcome {
    const states = plan.map((draw) => this.deps.sheets.state(draw.file));
    if (states.includes("loading")) return "waiting";
    const lost = plan.filter((draw) => this.deps.sheets.state(draw.file) === "missing");
    if (lost.length > 0) {
      for (const draw of lost) this.noteMissing(draw.file);
      this.states.set(key, "failed");
      return "failed";
    }
    try {
      this.deps.publish(key, this.baker.bake(plan));
    } catch (error) {
      this.deps.report(`world-view: look ${key} could not be baked: ${(error as Error).message}`);
      this.states.set(key, "failed");
      return "failed";
    }
    this.registry.add(key, now);
    this.states.set(key, "ready");
    return "baked";
  }

  private noteMissing(file: string): void {
    if (this.missing.has(file)) return;
    this.missing.add(file);
    this.deps.report(`world-view: avatar sheet ${file} is missing, avatars that use it stay grey`);
  }
}
