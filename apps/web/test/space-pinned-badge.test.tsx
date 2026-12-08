import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SpacePinnedBadge } from "#src/components/space-pinned-badge.tsx";

test("shows the Vietnamese pinned label for a pinned space", () => {
  expect(renderToStaticMarkup(<SpacePinnedBadge pinned />)).toContain("Đã ghim");
});

test("does not render the pinned label for an unpinned space", () => {
  expect(renderToStaticMarkup(<SpacePinnedBadge pinned={false} />)).toBe("");
});
