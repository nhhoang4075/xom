import { createMap, type MapData } from "@xom/core/sim";
import { TILE_PX } from "@xom/protocol/enums";
import Phaser from "phaser";
import type { WorldPointer } from "#src/avatar/hover.ts";
import { cameraBounds } from "#src/camera/camera-bounds.ts";
import { TapTracker } from "#src/camera/tap-tracker.ts";
import { PinchStepper, WheelStepper } from "#src/camera/zoom-gestures.ts";
import type { Size, ZoomDirection } from "#src/camera/zoom-presets.ts";
import { ZoomState } from "#src/camera/zoom-state.ts";
import { DoorStates } from "#src/items/door-states.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import { AvatarSprites } from "#src/scene/avatar-sprites.ts";
import { CollisionOverlay } from "#src/scene/collision-overlay.ts";
import { DEPTH, floorDepth } from "#src/scene/depth.ts";
import { drawBandOf } from "#src/scene/draw-band.ts";
import { loadEmoteArt } from "#src/scene/emote-textures.ts";
import { EventSigns } from "#src/scene/event-signs.ts";
import { ItemSprites, loadItemSheets } from "#src/scene/item-sprites.ts";
import { LockSigns, loadLockSignArt } from "#src/scene/lock-signs.ts";
import { NameTags } from "#src/scene/name-tags.ts";
import { OcclusionGhosts } from "#src/scene/occlusion-ghosts.ts";
import { PathOverlay } from "#src/scene/path-overlay.ts";
import { loadSpaceItemArt, SpaceItemSprites } from "#src/scene/space-item-sprites.ts";
import { addTileLayers, loadTilesets } from "#src/scene/tile-layers.ts";
import { WallSprites } from "#src/scene/wall-sprites.ts";
import { ZoneOverlay } from "#src/scene/zone-overlay.ts";
import type { AvatarSnapshot, ViewRect, WorldColors, WorldViewSource } from "#src/scene-input.ts";

const ZOOM_ANIMATION_MS = 400;

export interface WorldSceneOptions {
  map: RenderMap;
  collision: MapData;
  source: WorldViewSource;
  colors: WorldColors;
  assetsUrl: string;
  emoteImageUrl: (emoteKey: string) => string;
  collisionDebug: boolean;
  onTap?: ((point: { x: number; y: number }) => void) | undefined;
}

const EDIT_GRID_COLOR = 0x3a3a50;

export class WorldScene extends Phaser.Scene {
  private zones!: ZoneOverlay;
  private eventSigns!: EventSigns;
  private avatars!: AvatarSprites;
  private items!: ItemSprites;
  private spaceItems!: SpaceItemSprites;
  private editGrid: Phaser.GameObjects.Grid | undefined;
  private doors!: DoorStates;
  private lockSigns!: LockSigns;
  private ghosts!: OcclusionGhosts;
  private collisionOverlay!: CollisionOverlay;
  private collisionDebug: boolean;
  private followed: Phaser.GameObjects.GameObject | undefined;
  private zoomState!: ZoomState;
  private zoomTween: Phaser.Tweens.Tween | undefined;
  private mapPx!: Size;
  private readonly wheel = new WheelStepper();
  private readonly pinch = new PinchStepper();
  private pointerInside = false;
  private path!: PathOverlay;
  private readonly taps = new TapTracker();

  constructor(private readonly opts: WorldSceneOptions) {
    super("world");
    this.collisionDebug = opts.collisionDebug;
  }

  preload(): void {
    loadTilesets(this, this.opts.map, this.opts.assetsUrl);
    loadItemSheets(this, this.opts.map, this.opts.assetsUrl);
    loadSpaceItemArt(this, this.opts.assetsUrl);
    loadLockSignArt(this, this.opts.assetsUrl);
    loadEmoteArt(this, this.opts.emoteImageUrl);
  }

  create(): void {
    const { map, colors, collision } = this.opts;
    const baked = addTileLayers(this, map);
    const walls = new WallSprites(this, map);
    if (map.drawn && !(baked && walls.baked))
      console.info("world-view: tilesets missing, drawing flat tiles (run `bun run assets:build`)");

    const walkable = createMap(collision);
    const band = drawBandOf(walkable);
    this.items = new ItemSprites(this, map, band);
    this.spaceItems = new SpaceItemSprites(this);
    if (this.items.missing > 0)
      console.info(
        `world-view: ${this.items.missing} of ${map.items.length} items have no sheet, not drawn (run \`bun run assets:build\`)`,
      );
    this.doors = new DoorStates(collision.doors ?? [], (doorKey) => this.opts.source.doorOpen(doorKey));
    this.collisionOverlay = new CollisionOverlay(this, collision, this.doors, map.hitbox);
    this.collisionOverlay.setVisible(this.collisionDebug);

    this.zones = new ZoneOverlay(this, map, collision.doors ?? [], colors);
    this.eventSigns = new EventSigns(
      this,
      map,
      collision.doors ?? [],
      colors,
      new NameTags(this, colors.focusing),
    );
    this.lockSigns = new LockSigns(this, map, collision.doors ?? []);
    this.path = new PathOverlay(this, colors.self, (x, y) => {
      const elevation = walkable.topElevationAt(x, y);
      return floorDepth(y, elevation, band(x, y, elevation));
    });
    this.avatars = new AvatarSprites(
      this,
      colors,
      this.opts.assetsUrl,
      new NameTags(this, colors.focusing),
      band,
    );
    this.ghosts = new OcclusionGhosts(this, map);
    this.mapPx = { width: map.width * TILE_PX, height: map.height * TILE_PX };
    this.zoomState = new ZoomState();

    this.editGrid = this.add
      .grid(0, 0, this.mapPx.width, this.mapPx.height, TILE_PX, TILE_PX, undefined, 0, EDIT_GRID_COLOR, 0.12)
      .setOrigin(0, 0)
      .setDepth(DEPTH.floorDecor)
      .setVisible(false);

    const cam = this.cameras.main;
    cam.setBackgroundColor(map.outside);
    this.applyZoom();
    cam.centerOn(this.mapPx.width / 2, this.mapPx.height / 2);
    this.scale.on(Phaser.Scale.Events.RESIZE, () => {
      this.applyZoom();
      if (this.followed) this.follow(this.followed);
    });
    this.input.addPointer(1);
    this.input.on(
      Phaser.Input.Events.POINTER_WHEEL,
      (_pointer: unknown, _over: unknown, _dx: number, dy: number) =>
        this.stepZoom(this.wheel.push(dy, performance.now())),
    );
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (pointer: Phaser.Input.Pointer) => {
      this.pointerInside = true;
      this.taps.move(pointer);
    });
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      if (pointer.button === 0) this.taps.start(pointer);
    });
    this.input.on(Phaser.Input.Events.POINTER_UP, (pointer: Phaser.Input.Pointer) => this.release(pointer));
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, (pointer: Phaser.Input.Pointer) =>
      this.taps.end(pointer),
    );
    this.input.on(Phaser.Input.Events.GAME_OUT, () => {
      this.pointerInside = false;
    });
  }

  private release(pointer: Phaser.Input.Pointer): void {
    if (!this.taps.end(pointer)) return;
    const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    this.opts.onTap?.({ x: point.x, y: point.y });
  }

  private viewport(): Size {
    return { width: this.scale.width, height: this.scale.height };
  }

  private applyZoom(animate = false): void {
    const cam = this.cameras.main;
    const zoom = this.zoomState.zoom();
    this.zoomTween?.stop();
    this.zoomTween = undefined;
    if (!animate) {
      cam.setZoom(zoom);
      this.updateCameraBounds();
      return;
    }
    this.zoomTween = this.tweens.add({
      targets: cam,
      zoom,
      duration: this.opts.source.reducedMotion() ? 1 : ZOOM_ANIMATION_MS,
      ease: "Sine.easeInOut",
      onUpdate: () => this.updateCameraBounds(),
      onComplete: () => {
        this.zoomTween = undefined;
        this.updateCameraBounds();
      },
    });
  }

  private updateCameraBounds(): void {
    const cam = this.cameras.main;
    const bounds = cameraBounds(this.mapPx, this.opts.map.pad * TILE_PX, cam.zoom, this.viewport());
    cam.setBounds(bounds.x, bounds.y, bounds.width, bounds.height);
  }

  preloadLook(look: Parameters<AvatarSprites["preload"]>[0]): void {
    this.avatars?.preload(look);
  }

  zoomStep(direction: ZoomDirection): void {
    this.stepZoom(direction);
  }

  zoomNear(): void {
    this.zoomState.resetNear();
    this.applyZoom(true);
  }

  viewRect(): ViewRect | null {
    if (!this.zoomState) return null;
    const { x, y, width, height } = this.cameras.main.worldView;
    return { x, y, width, height };
  }

  private stepZoom(direction: ZoomDirection | null): void {
    if (!direction) return;
    this.zoomState.step(direction);
    this.applyZoom(true);
  }

  private pinchZoom(): void {
    const { pointer1, pointer2 } = this.input;
    if (!(pointer1?.isDown && pointer2?.isDown)) {
      this.pinch.end();
      return;
    }
    this.stepZoom(
      this.pinch.move(Phaser.Math.Distance.Between(pointer1.x, pointer1.y, pointer2.x, pointer2.y)),
    );
  }

  pointerWorldPoint(): WorldPointer | null {
    return this.hoverPoint(this.cameras.main);
  }

  private hoverPoint(cam: Phaser.Cameras.Scene2D.Camera): WorldPointer | null {
    const pointer = this.input.activePointer;
    if (!this.pointerInside || (pointer.wasTouch && !pointer.isDown)) return null;
    pointer.updateWorldPoint(cam);
    return { x: pointer.worldX, y: pointer.worldY };
  }

  setCollisionDebug(visible: boolean): void {
    this.collisionDebug = visible;
    this.collisionOverlay?.setVisible(visible);
  }

  toggleCollisionDebug(): boolean {
    this.setCollisionDebug(!this.collisionDebug);
    return this.collisionDebug;
  }

  private follow(target: Phaser.GameObjects.GameObject): void {
    const cam = this.cameras.main;
    cam.startFollow(target, true, 1, 1, cam.width % 2 === 0 ? 0 : -0.5, cam.height % 2 === 0 ? 0 : -0.5);
  }

  override update(): void {
    const cam = this.cameras.main;
    const { source } = this.opts;
    const avatars: AvatarSnapshot[] = [...source.avatars(performance.now())];
    this.pinchZoom();
    const zones = [...source.zones()];
    this.avatars.update(avatars, performance.now(), cam.zoom, this.hoverPoint(cam), source.display());
    this.zones.update(zones, avatars, cam.zoom);
    this.eventSigns.update(zones, cam.zoom);
    this.lockSigns.update(zones);
    this.path.update(source.path(), cam.zoom, performance.now());
    this.items.update(this.doors);
    this.editGrid?.setVisible(this.opts.source.editing?.() ?? false);
    this.spaceItems.update(source.spaceItems(), performance.now());
    this.collisionOverlay.update(avatars);
    const self = this.avatars.selfSprite();
    this.ghosts.update(self ? [self] : []);
    if (self !== this.followed) {
      this.followed = self;
      if (self) this.follow(self);
      else cam.stopFollow();
    }
  }
}
