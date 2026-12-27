import {
  type BubbleSource,
  bubbleLines,
  bubbleText,
  bubbleVisible,
  nameVisible,
  recBadgeVisible,
} from "#src/avatar/label-rules.ts";
import type { ZoomLevel } from "#src/camera/zoom.ts";
import { FRAME_HEIGHT } from "#src/look/sheet-layout.ts";
import { indicatorDepth } from "#src/scene/depth.ts";
import type { NameTag, NameTags } from "#src/scene/name-tags.ts";
import type { MapDisplaySettings } from "#src/scene-input.ts";

const NAME_TEXT = "#141417";
const SELF_NAME_TEXT = "#3242af";
const SELF_NAME_FILL = "#eef1ff";
const BUBBLE_TEXT = "#141417";
export const HEAD_TOP_OFFSET = 12;

export interface LabelInput {
  displayName: string;
  x: number;
  y: number;
  scale: number;
  level: ZoomLevel;
  isSelf: boolean;
  sameZone: boolean;
  hovered: boolean;
  recording: boolean;
  focusing: boolean;
  bubble: BubbleSource | null;
  now: number;
  display: MapDisplaySettings;
}

export class AvatarLabel {
  private readonly name: NameTag;
  private bubble: NameTag | undefined;
  private rec: NameTag | undefined;

  constructor(private readonly tags: NameTags) {
    this.name = tags.create();
  }

  update(input: LabelInput): void {
    this.updateName(input);
    this.updateRec(input);
    this.updateBubble(input);
  }

  private updateName(input: LabelInput): void {
    if (!nameVisible(input.level, input, input.display)) {
      this.name.hide();
      return;
    }
    const { x, y, scale } = input;
    const color = input.isSelf ? SELF_NAME_TEXT : NAME_TEXT;
    this.name.set(input.displayName, color, x, y - FRAME_HEIGHT + HEAD_TOP_OFFSET * scale);
    this.name.setSelf(input.isSelf, SELF_NAME_FILL);
    this.name.setIcon(input.focusing);
  }

  private updateRec(input: LabelInput): void {
    if (!recBadgeVisible(input.level, input.recording)) {
      this.rec?.remove();
      this.rec = undefined;
      return;
    }
    this.rec ??= this.tags.createRec();
    this.rec.setStack(indicatorDepth("name", input.isSelf));
    const { x, y, scale } = input;
    this.rec.set("REC", "#ffffff", x, y - FRAME_HEIGHT + HEAD_TOP_OFFSET * scale);
  }

  private updateBubble(input: LabelInput): void {
    if (!bubbleVisible(input.level, input.bubble, input.now, input.display)) {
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
    this.rec?.remove();
  }
}
