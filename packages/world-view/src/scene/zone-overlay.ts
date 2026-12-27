import { TILE_PX } from "@xom/protocol/enums";
import Phaser from "phaser";
import { indicatorScale, zoomLevel } from "#src/camera/zoom.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import { DEPTH } from "#src/scene/depth.ts";
import type { AvatarSnapshot, WorldColors, ZoneSnapshot } from "#src/scene-input.ts";
import { signPointsOf } from "#src/zone/event-sign.ts";
import { publishingCountInZone } from "#src/zone/publishing-count.ts";
import { LOCK_INDICATOR_OFFSET_PX, lockIndicatorPoints } from "#src/zone/zone-lock-indicator.ts";

const MEETING_CHIP_FONT_SIZE = 13;
const MEETING_CHIP_PADDING_X = 6;
const MEETING_CHIP_PADDING_Y = 3;
const MEETING_CHIP_RADIUS = 9;

interface MeetingChip {
  container: Phaser.GameObjects.Container;
  background: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text;
  count: number;
}

const LOCK_ICON_STROKE = 2.5;

export class ZoneOverlay {
  private readonly shapes: Phaser.GameObjects.Graphics;
  private readonly zones: ReadonlyMap<string, RenderMap["zones"][number]>;
  private readonly meetingChips = new Map<string, MeetingChip>();
  private readonly lockPoints: ReturnType<typeof signPointsOf>;
  private readonly lockIcons = new Map<string, Phaser.GameObjects.Graphics[]>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly map: RenderMap,
    doors: Parameters<typeof signPointsOf>[1],
    private readonly colors: WorldColors,
  ) {
    this.shapes = this.scene.add.graphics().setDepth(DEPTH.floorDecor);
    this.zones = new Map(map.zones.map((zone) => [zone.mapKey, zone]));
    this.lockPoints = signPointsOf(map, doors);
    this.redraw();
  }

  update(zones: Iterable<ZoneSnapshot>, avatars: readonly AvatarSnapshot[], zoom: number): void {
    const zoneSnapshots = [...zones];
    const level = zoomLevel(zoom);
    const showCounts = zoomLevel(zoom) === "far";
    const scale = indicatorScale(zoom);
    const visible = new Set<string>();
    const visibleLocks = new Set<string>();
    for (const zone of zoneSnapshots) {
      const points = this.lockPoints.get(zone.mapKey);
      if (!points) continue;
      const anchors = lockIndicatorPoints(zone.locked, level, points);
      if (anchors.length === 0) continue;
      visibleLocks.add(zone.mapKey);
      const icons = this.lockIconsFor(zone.mapKey, anchors.length);
      anchors.forEach((point, index) => {
        icons[index]
          ?.setPosition(point.x, point.y + LOCK_INDICATOR_OFFSET_PX * scale)
          .setScale(scale)
          .setVisible(true);
      });
      for (let index = anchors.length; index < icons.length; index += 1) icons[index]?.setVisible(false);
    }
    for (const mapKey of this.lockIcons.keys()) {
      if (!visibleLocks.has(mapKey)) this.removeLockIcons(mapKey);
    }
    if (showCounts) {
      for (const zone of zoneSnapshots) {
        const count = publishingCountInZone(zone.zoneId, avatars);
        if (count === 0) continue;
        const mapZone = this.zones.get(zone.mapKey);
        if (!mapZone) continue;
        visible.add(zone.mapKey);
        const x = (mapZone.rect.tx + mapZone.rect.tw / 2) * TILE_PX;
        const y = (mapZone.rect.ty + mapZone.rect.th / 2) * TILE_PX;
        const chip = this.meetingChip(zone.mapKey, count);
        chip.container.setPosition(x, y).setScale(scale).setVisible(true);
      }
    }
    for (const [mapKey, chip] of this.meetingChips) {
      if (!visible.has(mapKey)) chip.container.setVisible(false);
    }
  }

  private lockIconsFor(mapKey: string, count: number): Phaser.GameObjects.Graphics[] {
    const icons = this.lockIcons.get(mapKey) ?? [];
    while (icons.length < count) icons.push(this.drawLockIcon());
    this.lockIcons.set(mapKey, icons);
    return icons;
  }

  private drawLockIcon(): Phaser.GameObjects.Graphics {
    const color = Phaser.Display.Color.ValueToColor(this.colors.zoneLocked).color;
    const icon = this.scene.add.graphics().setDepth(DEPTH.indicators);
    icon.lineStyle(LOCK_ICON_STROKE, color, 1);
    icon.beginPath();
    icon.moveTo(-4, -1);
    icon.lineTo(-4, -5);
    icon.lineTo(-3, -8);
    icon.lineTo(0, -9);
    icon.lineTo(3, -8);
    icon.lineTo(4, -5);
    icon.lineTo(4, -1);
    icon.strokePath();
    icon.fillStyle(color, 1);
    icon.fillRoundedRect(-7, -2, 14, 11, 2);
    icon.fillStyle(Phaser.Display.Color.ValueToColor(this.colors.surface).color, 1);
    icon.fillCircle(0, 2, 1.25);
    icon.fillRect(-0.75, 3, 1.5, 2.5);
    return icon;
  }

  private removeLockIcons(mapKey: string): void {
    for (const icon of this.lockIcons.get(mapKey) ?? []) icon.destroy();
    this.lockIcons.delete(mapKey);
  }

  private meetingChip(mapKey: string, count: number): MeetingChip {
    const current = this.meetingChips.get(mapKey);
    if (current) {
      if (current.count !== count) this.updateChip(current, count);
      return current;
    }
    const background = this.scene.add.graphics();
    const label = this.scene.add
      .text(0, 0, "", {
        fontFamily: "system-ui, sans-serif",
        fontSize: `${MEETING_CHIP_FONT_SIZE}px`,
        fontStyle: "bold",
        color: this.colors.eventText,
      })
      .setOrigin(0.5);
    const container = this.scene.add.container(0, 0, [background, label]).setDepth(DEPTH.indicators);
    const chip = { container, background, label, count: -1 };
    this.updateChip(chip, count);
    this.meetingChips.set(mapKey, chip);
    return chip;
  }

  private updateChip(chip: MeetingChip, count: number): void {
    chip.count = count;
    chip.label.setText(`🎥 ${count}`);
    const width = chip.label.width + MEETING_CHIP_PADDING_X * 2;
    const height = chip.label.height + MEETING_CHIP_PADDING_Y * 2;
    chip.background.clear();
    chip.background.fillStyle(Phaser.Display.Color.ValueToColor(this.colors.event).color);
    chip.background.fillRoundedRect(-width / 2, -height / 2, width, height, MEETING_CHIP_RADIUS);
  }

  private redraw(): void {
    const g = this.shapes.clear();
    g.fillStyle(Phaser.Display.Color.ValueToColor(this.colors.area).color, 0.18);
    for (const a of this.map.areas)
      g.fillRect(a.bounds.tx * TILE_PX, a.bounds.ty * TILE_PX, a.bounds.tw * TILE_PX, a.bounds.th * TILE_PX);
  }
}
