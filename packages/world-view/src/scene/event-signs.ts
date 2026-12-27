import type { MapDoor } from "@xom/core/sim";
import Phaser from "phaser";
import { indicatorScale, zoomLevel } from "#src/camera/zoom.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import { DEPTH } from "#src/scene/depth.ts";
import type { WorldColors, ZoneSnapshot } from "#src/scene-input.ts";
import {
  type EventSignContent,
  eventSignContent,
  eventSignPoint,
  type SignPoints,
  signPointsOf,
  signText,
} from "#src/zone/event-sign.ts";

const SIGN_HEIGHT_PX = 24;
const SIGN_PADDING_PX = 10;
const SIGN_LIFT_PX = 4;
const TEXT_MAX_WIDTH_PX = 240;
const FONT_SIZE_PX = 13;
const FONT_FALLBACK = "system-ui, sans-serif";
const ICON_SIZE_PX = 16;
const ICON_VIEW_BOX = 24;
const ICON_STROKE = 2;
const CALENDAR_PATH =
  "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18";

interface Shown {
  image: Phaser.GameObjects.Image;
  content: string;
}

export class EventSigns {
  private readonly points: ReadonlyMap<string, SignPoints>;
  private readonly shown = new Map<string, Shown>();

  constructor(
    private readonly scene: Phaser.Scene,
    map: RenderMap,
    doors: readonly MapDoor[],
    private readonly colors: WorldColors,
  ) {
    this.points = signPointsOf(map, doors);
  }

  update(zones: Iterable<ZoneSnapshot>, zoom: number): void {
    const level = zoomLevel(zoom);
    const live = new Set<string>();
    for (const zone of zones) {
      const points = this.points.get(zone.mapKey);
      if (!points || zone.eventTitle === null) continue;
      live.add(zone.mapKey);
      const { x, y } = eventSignPoint(level, points);
      const scale = indicatorScale(zoom);
      this.signOf(zone.mapKey, eventSignContent(level, zone.eventTitle, zone.eventTime))
        .setPosition(x, y - SIGN_LIFT_PX * scale)
        .setScale(scale / resolution());
    }
    for (const mapKey of this.shown.keys()) if (!live.has(mapKey)) this.remove(mapKey);
  }

  private signOf(mapKey: string, content: EventSignContent): Phaser.GameObjects.Image {
    const key = content.kind === "text" ? `text:${content.text}:${content.time ?? ""}` : content.kind;
    const current = this.shown.get(mapKey);
    if (current?.content === key) return current.image;
    this.remove(mapKey);
    const texture = textureKey(mapKey);
    this.scene.textures.addCanvas(texture, this.draw(content))?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    const image = this.scene.add.image(0, 0, texture).setOrigin(0.5, 1).setDepth(DEPTH.indicators);
    this.shown.set(mapKey, { image, content: key });
    return image;
  }

  private remove(mapKey: string): void {
    const current = this.shown.get(mapKey);
    if (!current) return;
    current.image.destroy();
    this.scene.textures.remove(textureKey(mapKey));
    this.shown.delete(mapKey);
  }

  private draw(content: EventSignContent): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    const g = canvas.getContext("2d") as CanvasRenderingContext2D;
    const font = `600 ${FONT_SIZE_PX}px ${this.fontFamily()}`;
    g.font = font;
    const text =
      content.kind === "text"
        ? signText(content, TEXT_MAX_WIDTH_PX, (value) => g.measureText(value).width)
        : null;
    const width =
      text === null ? SIGN_HEIGHT_PX : 2 * Math.ceil(g.measureText(text).width / 2 + SIGN_PADDING_PX);
    const ratio = resolution();
    canvas.width = width * ratio;
    canvas.height = SIGN_HEIGHT_PX * ratio;
    g.scale(ratio, ratio);
    g.font = font;
    g.fillStyle = this.colors.event;
    g.beginPath();
    g.roundRect(0, 0, width, SIGN_HEIGHT_PX, SIGN_HEIGHT_PX / 2);
    g.fill();
    if (text === null) this.drawIcon(g);
    else {
      g.font = font;
      g.fillStyle = this.colors.eventText;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, width / 2, SIGN_HEIGHT_PX / 2 + 1);
    }
    return canvas;
  }

  private drawIcon(g: CanvasRenderingContext2D): void {
    const inset = (SIGN_HEIGHT_PX - ICON_SIZE_PX) / 2;
    g.translate(inset, inset);
    g.scale(ICON_SIZE_PX / ICON_VIEW_BOX, ICON_SIZE_PX / ICON_VIEW_BOX);
    g.strokeStyle = this.colors.eventText;
    g.lineWidth = ICON_STROKE;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.stroke(new Path2D(CALENDAR_PATH));
  }

  private fontFamily(): string {
    const styles = getComputedStyle(this.scene.game.canvas);
    return styles.getPropertyValue("--xom-font-sans").trim() || FONT_FALLBACK;
  }
}

const resolution = (): number => Math.max(2, Math.ceil(window.devicePixelRatio || 1));

const textureKey = (mapKey: string): string => `event-sign-${mapKey}`;
