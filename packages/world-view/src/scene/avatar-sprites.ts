import Phaser from "phaser";
import { indicatorScale, zoomLevel } from "#src/camera/zoom.ts";
import { animationKey } from "#src/look/animations.ts";
import { DEFAULT_LOOK_KEY, LookCache } from "#src/look/look-cache.ts";
import { lookKey } from "#src/look/look-key.ts";
import { type ResolvedLook, resolveLook } from "#src/look/resolve-look.ts";
import { SheetLibrary } from "#src/look/sheet-library.ts";
import { AvatarLabel } from "#src/scene/avatar-labels.ts";
import { DEPTH, worldDepth } from "#src/scene/depth.ts";
import { DOT_TEXTURE_KEY, ensureDotTexture } from "#src/scene/dot-texture.ts";
import {
  createCanvasSurface,
  fetchSheetImage,
  publishLookTexture,
  retireLookTexture,
} from "#src/scene/look-textures.ts";
import { ensureShadowTexture, SHADOW_TEXTURE_KEY } from "#src/scene/shadow-texture.ts";
import type { AvatarSnapshot, WorldColors } from "#src/scene-input.ts";

const SHADOW_WIDTH = 24;
const SHADOW_HEIGHT = 8;
const SHADOW_LIFT = 1;
const DOT_SIZE_PX = 8;
const DOT_RING_PX = 12;
const DOT_LIFT = 16;
const RING_LAYER = -0.5;

interface Entry {
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  dot: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image | undefined;
  label: AvatarLabel;
  look: AvatarSnapshot["look"];
  resolved: ResolvedLook;
  lookKey: string;
  shownKey: string;
  animKey: string;
}

export class AvatarSprites {
  private readonly entries = new Map<number, Entry>();
  private readonly looks: LookCache;
  private readonly presenceTints: Map<string, number>;
  private readonly offlineTint: number;
  private self: number | undefined;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly colors: WorldColors,
    assetBase: string,
  ) {
    ensureShadowTexture(scene);
    ensureDotTexture(scene);
    const sheets = new SheetLibrary((file) => fetchSheetImage(`${assetBase}/avatars/${file}`));
    this.looks = new LookCache({
      createSurface: createCanvasSurface,
      sheets,
      publish: (key, surface) => publishLookTexture(scene, key, surface),
      retire: (key) => retireLookTexture(scene, key),
      report: (message) => console.info(message),
    });
    const tint = (css: string) => Phaser.Display.Color.ValueToColor(css).color;
    this.presenceTints = new Map(Object.entries(colors.presence).map(([state, css]) => [state, tint(css)]));
    this.offlineTint = tint(colors.presence.offline);
  }

  selfSprite(): Phaser.GameObjects.Sprite | undefined {
    return this.self !== undefined ? this.entries.get(this.self)?.sprite : undefined;
  }

  update(avatars: readonly AvatarSnapshot[], now: number, zoom: number): void {
    const level = zoomLevel(zoom);
    const scale = indicatorScale(zoom);
    const selfZone = avatars.find((a) => a.isSelf)?.zoneId ?? null;
    const seen = new Set<number>();
    this.self = undefined;
    for (const a of avatars) {
      seen.add(a.shortId);
      if (a.isSelf) this.self = a.shortId;
      const entry = this.entries.get(a.shortId) ?? this.create(a);
      this.syncLook(entry, a, now);
      const x = Math.round(a.x);
      const y = Math.round(a.y);
      const depth = worldDepth(x, y);
      const near = level !== "far";
      entry.sprite.setPosition(x, y).setDepth(depth).setVisible(near);
      entry.shadow
        .setPosition(x, y - SHADOW_LIFT)
        .setDepth(DEPTH.shadows)
        .setVisible(near);
      this.placeDot(entry, a, x, y, scale, near);
      entry.label.update({
        displayName: a.displayName,
        x,
        y,
        scale,
        level,
        isSelf: a.isSelf,
        sameZone: a.zoneId !== null && a.zoneId === selfZone,
        bubble: a.bubble,
        now,
      });
    }
    for (const [id, entry] of this.entries)
      if (!seen.has(id)) {
        this.looks.release(entry.shownKey, now);
        this.destroy(entry);
        this.entries.delete(id);
      }
    this.looks.step(now);
  }

  private placeDot(
    entry: Entry,
    a: AvatarSnapshot,
    x: number,
    y: number,
    scale: number,
    near: boolean,
  ): void {
    entry.dot.setVisible(!near);
    if (near || !a.isSelf) entry.ring?.setVisible(false);
    if (near) return;
    const depth = worldDepth(x, y);
    entry.dot
      .setPosition(x, y - DOT_LIFT)
      .setDepth(depth)
      .setDisplaySize(DOT_SIZE_PX * scale, DOT_SIZE_PX * scale)
      .setTint(this.presenceTints.get(a.presence) ?? this.offlineTint);
    if (!a.isSelf) return;
    entry.ring ??= this.scene.add.image(0, 0, DOT_TEXTURE_KEY);
    entry.ring
      .setVisible(true)
      .setPosition(x, y - DOT_LIFT)
      .setDepth(worldDepth(x, y, RING_LAYER))
      .setDisplaySize(DOT_RING_PX * scale, DOT_RING_PX * scale);
  }

  private syncLook(entry: Entry, a: AvatarSnapshot, now: number): void {
    if (a.look !== entry.look) {
      entry.look = a.look;
      entry.resolved = resolveLook(a.look);
      entry.lookKey = lookKey(entry.resolved);
    }
    const shown = this.looks.textureFor(entry.lookKey, entry.resolved);
    if (shown !== entry.shownKey) {
      this.looks.release(entry.shownKey, now);
      this.looks.acquire(shown);
      entry.shownKey = shown;
    }
    const key = animationKey(shown, a.walking ? "walk" : "idle", a.dir);
    if (key === entry.animKey) return;
    entry.animKey = key;
    entry.sprite.play(key);
  }

  private create(a: AvatarSnapshot): Entry {
    const resolved = resolveLook(a.look);
    const entry: Entry = {
      sprite: this.scene.add.sprite(0, 0, DEFAULT_LOOK_KEY, 0).setOrigin(0.5, 1),
      shadow: this.scene.add.image(0, 0, SHADOW_TEXTURE_KEY).setDisplaySize(SHADOW_WIDTH, SHADOW_HEIGHT),
      dot: this.scene.add.image(0, 0, DOT_TEXTURE_KEY).setVisible(false),
      ring: undefined,
      label: new AvatarLabel(this.scene, this.colors),
      look: a.look,
      resolved,
      lookKey: lookKey(resolved),
      shownKey: "",
      animKey: "",
    };
    this.entries.set(a.shortId, entry);
    return entry;
  }

  private destroy(entry: Entry): void {
    entry.sprite.destroy();
    entry.shadow.destroy();
    entry.dot.destroy();
    entry.ring?.destroy();
    entry.label.destroy();
  }
}
