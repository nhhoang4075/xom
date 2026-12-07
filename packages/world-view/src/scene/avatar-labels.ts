import type Phaser from "phaser";
import {
  type BubbleSource,
  bubbleLines,
  bubbleText,
  bubbleVisible,
  labelExpired,
  nameVisible,
} from "#src/avatar/label-rules.ts";
import type { ZoomLevel } from "#src/camera/zoom.ts";
import { FRAME_HEIGHT } from "#src/look/sheet-layout.ts";
import { indicatorDepth } from "#src/scene/depth.ts";
import { labelFont, labelResolution } from "#src/scene/label-text-style.ts";
import type { WorldColors } from "#src/scene-input.ts";

const BUBBLE_FILL = 0xffffff;
const BUBBLE_STROKE = 0x141417;
const BUBBLE_TEXT = "#141417";
const BUBBLE_RADIUS = 10;
const BUBBLE_PAD_X = 8;
const BUBBLE_PAD_Y = 5;
const BUBBLE_TAIL = 6;
const BUBBLE_WRAP_WIDTH = 150;
const BUBBLE_ABOVE_HEAD = 4;
const HEAD_TOP_OFFSET = 26;
const NAME_LINE_HEIGHT = 16;

export interface LabelInput {
  displayName: string;
  x: number;
  y: number;
  scale: number;
  level: ZoomLevel;
  isSelf: boolean;
  sameZone: boolean;
  hovered: boolean;
  bubble: BubbleSource | null;
  now: number;
}

class BubbleBox {
  private readonly box: Phaser.GameObjects.Container;
  private readonly background: Phaser.GameObjects.Graphics;
  private readonly text: Phaser.GameObjects.Text;
  private shown = "";
  private shownLines = 0;

  constructor(scene: Phaser.Scene) {
    this.background = scene.add.graphics();
    this.text = scene.add
      .text(0, 0, "", {
        fontFamily: labelFont(),
        fontSize: "12px",
        color: BUBBLE_TEXT,
        align: "center",
        wordWrap: { width: BUBBLE_WRAP_WIDTH },
        resolution: labelResolution(),
      })
      .setOrigin(0.5, 0.5);
    this.box = scene.add.container(0, 0, [this.background, this.text]);
  }

  place(x: number, y: number, scale: number, depth: number): void {
    this.box
      .setPosition(x, y - FRAME_HEIGHT + HEAD_TOP_OFFSET - BUBBLE_ABOVE_HEAD - NAME_LINE_HEIGHT)
      .setScale(scale)
      .setDepth(depth);
  }

  show(text: string, lines: number): void {
    if (text === this.shown && lines === this.shownLines) return;
    this.shown = text;
    this.shownLines = lines;
    this.text.setMaxLines(lines).setText(text);
    const width = this.text.width + 2 * BUBBLE_PAD_X;
    const height = this.text.height + 2 * BUBBLE_PAD_Y;
    const top = -height - BUBBLE_TAIL;
    this.text.setPosition(0, top + height / 2);
    this.background
      .clear()
      .fillStyle(BUBBLE_FILL, 1)
      .lineStyle(1, BUBBLE_STROKE, 0.18)
      .fillRoundedRect(-width / 2, top, width, height, BUBBLE_RADIUS)
      .strokeRoundedRect(-width / 2, top, width, height, BUBBLE_RADIUS)
      .fillTriangle(-BUBBLE_TAIL, top + height - 1, BUBBLE_TAIL, top + height - 1, 0, 0);
  }

  destroy(): void {
    this.box.destroy();
  }
}

export class AvatarLabel {
  private name: Phaser.GameObjects.Text | undefined;
  private nameHiddenSince: number | null = null;
  private bubble: BubbleBox | undefined;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly colors: WorldColors,
  ) {}

  update(input: LabelInput): void {
    this.updateName(input);
    this.updateBubble(input);
  }

  private updateName(input: LabelInput): void {
    const { now, x, y, scale, isSelf } = input;
    if (!nameVisible(input.level, input)) {
      this.name?.setVisible(false);
      this.nameHiddenSince ??= now;
      if (labelExpired(this.nameHiddenSince, now)) {
        this.name?.destroy();
        this.name = undefined;
      }
      return;
    }
    this.nameHiddenSince = null;
    this.name ??= this.scene.add
      .text(0, 0, "", {
        fontFamily: labelFont(),
        fontSize: "13px",
        fontStyle: "500",
        color: this.colors.text,
        stroke: "#ffffff",
        strokeThickness: 3,
        resolution: labelResolution(),
      })
      .setOrigin(0.5, 1);
    if (this.name.text !== input.displayName) this.name.setText(input.displayName);
    this.name
      .setVisible(true)
      .setScale(scale)
      .setPosition(x, y - FRAME_HEIGHT + HEAD_TOP_OFFSET * scale)
      .setDepth(indicatorDepth("name", isSelf));
  }

  private updateBubble(input: LabelInput): void {
    if (!bubbleVisible(input.level, input.bubble, input.now)) {
      this.bubble?.destroy();
      this.bubble = undefined;
      return;
    }
    this.bubble ??= new BubbleBox(this.scene);
    this.bubble.show(bubbleText(input.bubble.text, input.level), bubbleLines(input.level));
    this.bubble.place(input.x, input.y, input.scale, indicatorDepth("bubble", input.isSelf));
  }

  destroy(): void {
    this.name?.destroy();
    this.bubble?.destroy();
  }
}
