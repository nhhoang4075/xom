import { describe, expect, test } from "bun:test";
import { mapPreviewPoint } from "#src/lib/world/map-preview-point.ts";

describe("mapPreviewPoint", () => {
  test("converts a click using the SVG viewBox and displayed scale", () => {
    expect(
      mapPreviewPoint(
        150,
        100,
        { left: 100, top: 50, width: 200, height: 100 },
        { x: 32, y: 64, width: 400, height: 200 },
      ),
    ).toEqual({ x: 132, y: 164 });
  });

  test("accounts for the centered letterbox from preserveAspectRatio meet", () => {
    expect(
      mapPreviewPoint(
        150,
        100,
        { left: 100, top: 50, width: 200, height: 100 },
        { x: 32, y: 64, width: 100, height: 100 },
      ),
    ).toEqual({ x: 32, y: 114 });
    expect(
      mapPreviewPoint(
        105,
        100,
        { left: 100, top: 50, width: 200, height: 100 },
        { x: 32, y: 64, width: 100, height: 100 },
      ),
    ).toBeNull();
  });

  test("rejects points outside the drawn map and invalid dimensions", () => {
    expect(
      mapPreviewPoint(
        301,
        100,
        { left: 100, top: 50, width: 200, height: 100 },
        { x: 0, y: 0, width: 100, height: 50 },
      ),
    ).toBeNull();
    expect(
      mapPreviewPoint(
        100,
        100,
        { left: 0, top: 0, width: 0, height: 100 },
        { x: 0, y: 0, width: 10, height: 10 },
      ),
    ).toBeNull();
  });
});
