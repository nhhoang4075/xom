import Phaser from "phaser";
import { worldAssetUrl } from "#src/assets/asset-url.ts";
import { focusIconLift, focusIconVisible } from "#src/avatar/focus-icon.ts";
import { hoveredTarget, type WorldPointer } from "#src/avatar/hover.ts";
import { nameVisible, recBadgeVisible } from "#src/avatar/label-rules.ts";
import { avatarAnimationKey } from "#src/avatar/level-animation.ts";
import { indicatorScale, type ZoomLevel, zoomLevel } from "#src/camera/zoom.ts";
import { isEmoteArtKey } from "#src/emote/emote-art.ts";
import { type EmoteFrame, emoteFrame } from "#src/emote/emote-frame.ts";
import { fetchSheetImage } from "#src/look/fetch-sheet.ts";
import { DEFAULT_LOOK_KEY, LookCache } from "#src/look/look-cache.ts";
import { lookKey } from "#src/look/look-key.ts";
import { FRAME_HEIGHT } from "#src/look/sheet-layout.ts";
import { SheetLibrary } from "#src/look/sheet-library.ts";
import { AvatarLabel, HEAD_TOP_OFFSET } from "#src/scene/avatar-labels.ts";
import { floorDepth, indicatorDepth, worldDepth } from "#src/scene/depth.ts";
import { DOT_TEXTURE_KEY, ensureDotTexture } from "#src/scene/dot-texture.ts";
import type { DrawBand } from "#src/scene/draw-band.ts";
import { emoteTextureKey, smoothEmoteTextures } from "#src/scene/emote-textures.ts";
import {
  ensureFocusIconTexture,
  FOCUS_ICON_SIZE_PX,
  FOCUS_ICON_TEXTURE_KEY,
} from "#src/scene/focus-icon-texture.ts";
import { createCanvasSurface, publishLookTexture, retireLookTexture } from "#src/scene/look-textures.ts";
import type { NameTags } from "#src/scene/name-tags.ts";
import { publishReducedWalk, retireReducedWalk } from "#src/scene/reduced-walk-animations.ts";
import { ensureShadowTexture, SHADOW_TEXTURE_KEY } from "#src/scene/shadow-texture.ts";
import type { AvatarSnapshot, WorldColors } from "#src/scene-input.ts";

const SHADOW_WIDTH = 24;
const SHADOW_HEIGHT = 8;
const SHADOW_LIFT = 1;
const DOT_SIZE_PX = 8;
const DOT_RING_PX = 12;
const DOT_LIFT = 16;
const RING_LAYER = -0.5;
const EMOTE_DISPLAY_PX = 28;
const EMOTE_LIFT_PX = 16;
const HIDDEN_EMOTE: EmoteFrame = { visible: false, scale: 0 };

interface Entry {
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  dot: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image | undefined;
  label: AvatarLabel;
  look: AvatarSnapshot["look"];
  lookKey: string;
  shownKey: string;
  animKey: string;
  waiting: boolean;
  readyAt: number | null;
  emote: Phaser.GameObjects.Image | undefined;
  emoteKey: string;
  focusIcon: Phaser.GameObjects.Image | undefined;
}

const FADE_IN_MS = 160;

export class AvatarSprites {
  private readonly entries = new Map<number, Entry>();
  private readonly looks: LookCache;
  private readonly presenceTints: Map<string, number>;
  private readonly offlineTint: number;
  private self: number | undefined;
  private readonly reducedMotion: boolean;

  constructor(
    private readonly scene: Phaser.Scene,
    colors: WorldColors,
    assetsUrl: string,
    private readonly tags: NameTags,
    private readonly band: DrawBand,
  ) {
    ensureShadowTexture(scene);
    ensureDotTexture(scene);
    ensureFocusIconTexture(scene, colors.focusing, colors.surface);
    smoothEmoteTextures(scene);
    const sheets = new SheetLibrary((file) => fetchSheetImage(worldAssetUrl(`avatars/${file}`, assetsUrl)));
    this.looks = new LookCache({
      createSurface: createCanvasSurface,
      sheets,
      publish: (key, surface) => {
        publishLookTexture(scene, key, surface);
        publishReducedWalk(scene, key);
      },
      retire: (key) => {
        retireReducedWalk(scene, key);
        retireLookTexture(scene, key);
      },
      report: (message) => console.info(message),
    });
    const tint = (css: string) => Phaser.Display.Color.ValueToColor(css).color;
    this.presenceTints = new Map(Object.entries(colors.presence).map(([state, css]) => [state, tint(css)]));
    this.offlineTint = tint(colors.presence.offline);
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  preload(look: AvatarSnapshot["look"]): void {
    this.looks.textureFor(lookKey(look), look);
  }

  selfSprite(): Phaser.GameObjects.Sprite | undefined {
    return this.self !== undefined ? this.entries.get(this.self)?.sprite : undefined;
  }

  update(avatars: readonly AvatarSnapshot[], now: number, zoom: number, pointer: WorldPointer | null): void {
    const level = zoomLevel(zoom);
    const scale = indicatorScale(zoom);
    const selfZone = avatars.find((a) => a.isSelf)?.zoneId ?? null;
    const hovered =
      level === "far"
        ? hoveredTarget(
            pointer,
            avatars.map((a) => ({ id: a.shortId, x: a.x, y: a.y - DOT_LIFT })),
            zoom,
          )
        : null;
    const seen = new Set<number>();
    this.self = undefined;
    for (const a of avatars) {
      seen.add(a.shortId);
      if (a.isSelf) this.self = a.shortId;
      const entry = this.entries.get(a.shortId) ?? this.create(a);
      this.syncLook(entry, a, now, level);
      const x = Math.round(a.x);
      const y = Math.round(a.y);
      const band = this.band(x, y, a.elevation);
      const depth = worldDepth(x, y, 0, band);
      const near = level !== "far";
      const drawn = near && !entry.waiting;
      const alpha = entry.readyAt === null ? 1 : Math.min(1, (now - entry.readyAt) / FADE_IN_MS);
      entry.sprite.setPosition(x, y).setDepth(depth).setVisible(drawn).setAlpha(alpha);
      entry.shadow
        .setPosition(x, y - SHADOW_LIFT)
        .setDepth(floorDepth(y, a.elevation, band))
        .setVisible(drawn)
        .setAlpha(alpha);
      this.placeDot(entry, a, x, y, scale, near);
      this.placeEmote(entry, a, x, y, level, now);
      const sameZone = a.zoneId !== null && a.zoneId === selfZone;
      const isHovered = a.shortId === hovered;
      const nameShown = nameVisible(level, { isSelf: a.isSelf, sameZone, hovered: isHovered });
      this.placeFocusIcon(entry, a, x, y, scale, level, nameShown);
      entry.label.update({
        displayName: a.displayName,
        x,
        y,
        scale,
        level,
        isSelf: a.isSelf,
        sameZone,
        hovered: isHovered,
        recording: a.recording,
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
    const band = this.band(x, y, a.elevation);
    const depth = worldDepth(x, y, 0, band);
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
      .setDepth(worldDepth(x, y, RING_LAYER, band))
      .setDisplaySize(DOT_RING_PX * scale, DOT_RING_PX * scale);
  }

  private placeEmote(
    entry: Entry,
    a: AvatarSnapshot,
    x: number,
    y: number,
    level: ZoomLevel,
    now: number,
  ): void {
    const key = a.emote && isEmoteArtKey(a.emote.key) ? a.emote.key : undefined;
    const textureKey = key !== undefined ? emoteTextureKey(key) : undefined;
    const frame =
      a.emote && textureKey !== undefined && this.scene.textures.exists(textureKey)
        ? emoteFrame(now - a.emote.at, level, this.reducedMotion)
        : HIDDEN_EMOTE;
    if (!frame.visible || textureKey === undefined) {
      entry.emote?.setVisible(false);
      return;
    }
    entry.emote ??= this.scene.add.image(0, 0, textureKey).setOrigin(0.5, 1);
    if (entry.emoteKey !== textureKey) {
      entry.emote.setTexture(textureKey);
      entry.emoteKey = textureKey;
    }
    entry.emote
      .setVisible(true)
      .setPosition(x, y - FRAME_HEIGHT - EMOTE_LIFT_PX)
      .setDisplaySize(EMOTE_DISPLAY_PX * frame.scale, EMOTE_DISPLAY_PX * frame.scale)
      .setDepth(indicatorDepth("bubble", a.isSelf));
  }

  private placeFocusIcon(
    entry: Entry,
    a: AvatarSnapshot,
    x: number,
    y: number,
    scale: number,
    level: ZoomLevel,
    nameShown: boolean,
  ): void {
    if (!focusIconVisible(level, a.presence, a.activity)) {
      entry.focusIcon?.setVisible(false);
      return;
    }
    entry.focusIcon ??= this.scene.add.image(0, 0, FOCUS_ICON_TEXTURE_KEY).setOrigin(0.5, 1);
    const lift = focusIconLift(nameShown, recBadgeVisible(level, a.recording));
    entry.focusIcon
      .setVisible(true)
      .setPosition(x, y - FRAME_HEIGHT + (HEAD_TOP_OFFSET - lift) * scale)
      .setDisplaySize(FOCUS_ICON_SIZE_PX * scale, FOCUS_ICON_SIZE_PX * scale)
      .setDepth(indicatorDepth("name", a.isSelf));
  }

  private syncLook(entry: Entry, a: AvatarSnapshot, now: number, level: ZoomLevel): void {
    if (a.look !== entry.look) {
      entry.look = a.look;
      entry.lookKey = lookKey(a.look);
    }
    const shown = this.looks.textureFor(entry.lookKey, entry.look);
    const waiting = this.looks.isWaiting(entry.lookKey);
    if (entry.waiting && !waiting) entry.readyAt = now;
    entry.waiting = waiting;
    if (shown !== entry.shownKey) {
      this.looks.release(entry.shownKey, now);
      this.looks.acquire(shown);
      entry.shownKey = shown;
    }
    const key = avatarAnimationKey(shown, level, a.walking, a.dir);
    if (key === entry.animKey) return;
    entry.animKey = key;
    entry.sprite.play(key);
  }

  private create(a: AvatarSnapshot): Entry {
    const entry: Entry = {
      sprite: this.scene.add.sprite(0, 0, DEFAULT_LOOK_KEY, 0).setOrigin(0.5, 1),
      shadow: this.scene.add.image(0, 0, SHADOW_TEXTURE_KEY).setDisplaySize(SHADOW_WIDTH, SHADOW_HEIGHT),
      dot: this.scene.add.image(0, 0, DOT_TEXTURE_KEY).setVisible(false),
      ring: undefined,
      label: new AvatarLabel(this.tags),
      look: a.look,
      lookKey: lookKey(a.look),
      shownKey: "",
      animKey: "",
      waiting: true,
      readyAt: null,
      emote: undefined,
      emoteKey: "",
      focusIcon: undefined,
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
    entry.emote?.destroy();
    entry.focusIcon?.destroy();
  }
}
