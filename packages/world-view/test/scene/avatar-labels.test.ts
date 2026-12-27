import { expect, test } from "bun:test";
import { AvatarLabel, type LabelInput } from "#src/scene/avatar-labels.ts";
import type { NameTag, NameTags } from "#src/scene/name-tags.ts";

function fakeTags() {
  const shown = new Set<string>();
  const tag = (kind: string) =>
    ({
      set: () => shown.add(kind),
      hide: () => shown.delete(kind),
      remove: () => shown.delete(kind),
      setSelf: () => {},
      setIcon: () => {},
      setLines: () => {},
      setStack: () => {},
    }) as unknown as NameTag;
  const tags = {
    create: () => tag("name"),
    createBubble: () => tag("bubble"),
    createRec: () => tag("rec"),
  } as unknown as NameTags;
  return { shown, tags };
}

const input: LabelInput = {
  displayName: "An",
  x: 0,
  y: 0,
  scale: 1,
  level: "mid",
  isSelf: false,
  sameZone: true,
  hovered: false,
  recording: false,
  focusing: false,
  bubble: { text: "Chào", at: 0 },
  now: 1000,
  display: { showChatBubbles: true, showNamesAtMidZoom: true },
};

test("each display switch hides and restores its own part of a label already on the map", () => {
  const { shown, tags } = fakeTags();
  const label = new AvatarLabel(tags);
  label.update(input);
  expect([...shown].sort()).toEqual(["bubble", "name"]);
  label.update({ ...input, display: { showChatBubbles: false, showNamesAtMidZoom: true } });
  expect([...shown]).toEqual(["name"]);
  label.update({ ...input, display: { showChatBubbles: true, showNamesAtMidZoom: false } });
  expect([...shown]).toEqual(["bubble"]);
  label.update(input);
  expect([...shown].sort()).toEqual(["bubble", "name"]);
});
