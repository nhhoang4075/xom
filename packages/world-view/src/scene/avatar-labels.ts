import {
  type BubbleSource,
  bubbleLines,
  bubbleText,
  bubbleVisible,
  nameVisible,
} from "#src/avatar/label-rules.ts";
import type { ZoomLevel } from "#src/camera/zoom.ts";
import { FRAME_HEIGHT } from "#src/look/sheet-layout.ts";
import { indicatorDepth } from "#src/scene/depth.ts";
import type { NameTag, NameTags } from "#src/scene/name-tags.ts";

const NAME_TEXT = "#141417";
const SELF_NAME_TEXT = "#3242af";
const SELF_NAME_FILL = "#eef1ff";
const BUBBLE_TEXT = "#141417";
const HEAD_TOP_OFFSET = 12;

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

export class AvatarLabel {
  private readonly name: NameTag;
  private bubble: NameTag | undefined;

  constructor(private readonly tags: NameTags) {
    this.name = tags.create();
  }

  update(input: LabelInput): void {
    this.updateName(input);
    this.updateBubble(input);
  }

  private updateName(input: LabelInput): void {
    if (!nameVisible(input.level, input)) {
      this.name.hide();
      return;
    }
    const { x, y, scale } = input;
    const color = input.isSelf ? SELF_NAME_TEXT : NAME_TEXT;
    this.name.set(input.displayName, color, x, y - FRAME_HEIGHT + HEAD_TOP_OFFSET * scale);
    this.name.setSelf(input.isSelf, SELF_NAME_FILL);
  }

  private updateBubble(input: LabelInput): void {
    if (!bubbleVisible(input.level, input.bubble, input.now)) {
      this.bubble?.remove();
      this.bubble = undefined;
      return;
    }
    this.bubble ??= this.tags.createBubble();
    this.bubble.setLines(bubbleLines(input.level));
    this.bubble.setStack(indicatorDepth("bubble", input.isSelf));
    const { x, y, scale } = input;
    this.bubble.set(
      bubbleText(input.bubble.text, input.level),
      BUBBLE_TEXT,
      x,
      y - FRAME_HEIGHT + HEAD_TOP_OFFSET * scale,
    );
  }

  destroy(): void {
    this.name.remove();
    this.bubble?.remove();
  }
}
