import { describe, expect, test } from "bun:test";
import { templateMap } from "@xom/core/sim";
import { zoomLevel } from "#src/camera/zoom.ts";
import { collisionMapFor } from "#src/maps/collision-map-for.ts";
import { flatRenderMap } from "#src/maps/flat-render-map.ts";
import { renderMapFor } from "#src/maps/render-map-for.ts";
import { eventSignContent, eventSignPoint, fitText, signPointsOf, signText } from "#src/zone/event-sign.ts";

describe("event sign content (spec/12 §6)", () => {
  test("near shows the event name", () => {
    expect(eventSignContent(zoomLevel(1), "Workshop Git", null)).toEqual({
      kind: "text",
      text: "Đang có lịch: Workshop Git",
    });
    expect(eventSignContent(zoomLevel(2), " Workshop\n Git ", null)).toEqual({
      kind: "text",
      text: "Đang có lịch: Workshop Git",
    });
  });

  test("near adds the time when there is one", () => {
    expect(eventSignContent(zoomLevel(1), "Sự kiện riêng", "14:00–15:00")).toEqual({
      kind: "text",
      text: "Đang có lịch: Sự kiện riêng",
      time: "14:00–15:00",
    });
  });

  test("mid shows the chip without the name", () => {
    expect(eventSignContent(zoomLevel(0.5), "Workshop Git", null)).toEqual({
      kind: "text",
      text: "Đang có lịch",
    });
  });

  test("the overview still shows the calendar icon", () => {
    expect(eventSignContent(zoomLevel(0.25), "Workshop Git", null)).toEqual({ kind: "icon" });
  });
});

describe("event sign position", () => {
  const map = renderMapFor("team_office");
  const points = signPointsOf(map, collisionMapFor(map).doors ?? []);

  test("every zone has a point", () => {
    expect([...points.keys()].sort()).toEqual(map.zones.map((z) => z.mapKey).sort());
  });

  test("near is above the door that leads into the zone", () => {
    expect(points.get("meeting-a")?.door).toEqual({ x: 7 * 32, y: 12 * 32 + 16 });
    expect(points.get("meeting-b")?.door).toEqual({ x: 20 * 32, y: 12 * 32 + 16 });
    expect(points.get("pantry")?.door).toEqual({ x: 9 * 32, y: 20 * 32 + 16 });
    expect(points.get("focus")?.door).toEqual({ x: 29 * 32, y: 20 * 32 + 16 });
  });

  test("the label point is the centre of the top edge of the zone", () => {
    expect(points.get("meeting-a")?.label).toEqual({ x: 7.5 * 32, y: 4 * 32 });
  });

  test("a zone without a drawn door falls back to its label point", () => {
    const garden = points.get("garden");
    expect(garden?.door).toEqual({ x: 50.5 * 32, y: 18 * 32 });
    const flat = flatRenderMap(templateMap("club_house"));
    for (const { door, label } of signPointsOf(flat, []).values()) expect(door).toEqual(label);
  });

  test("near uses the door, mid and far the label point", () => {
    const at = { door: { x: 1, y: 1 }, label: { x: 2, y: 2 } };
    expect(eventSignPoint("near", at)).toEqual(at.door);
    expect(eventSignPoint("mid", at)).toEqual(at.label);
    expect(eventSignPoint("far", at)).toEqual(at.label);
  });
});

describe("fitText", () => {
  const widthOf = (text: string) => [...text].length;

  test("keeps a text that fits", () => {
    expect(fitText("Workshop", 8, widthOf)).toBe("Workshop");
  });

  test("cuts a long text to the width with an ellipsis", () => {
    expect(fitText("Workshop Git", 6, widthOf)).toBe("Works…");
    expect(fitText("Workshop Git", 10, widthOf)).toBe("Workshop…");
  });

  test("a sign cuts the name, never the time", () => {
    expect(signText({ text: "Workshop Git" }, 6, widthOf)).toBe("Works…");
    expect(signText({ text: "Workshop Git", time: "14:00–15:00" }, 6, widthOf)).toBe("Works… · 14:00–15:00");
  });
});
