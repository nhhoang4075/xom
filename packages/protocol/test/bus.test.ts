import { describe, expect, test } from "bun:test";
import { BusEvent, busEventDefs, parseStreamFields, toStreamFields } from "#src/bus/index.ts";
import { busExamples } from "#src/examples.ts";

const IRREGULAR_PAST = new Set(["left", "sent"]);

describe("BusEvent", () => {
  test("entity.pastTense names, no duplicates", () => {
    const seen = new Set<string>();
    for (const d of busEventDefs) {
      expect(d.type).toMatch(/^[a-z]+\.[a-z]+(?:_[a-z]+)*$/);
      const last = d.type.split(/[._]/).at(-1) as string;
      expect({ type: d.type, ok: last.endsWith("ed") || IRREGULAR_PAST.has(last) }).toEqual({
        type: d.type,
        ok: true,
      });
      expect(seen.has(d.type)).toBe(false);
      seen.add(d.type);
    }
  });
  test("wallet changes can be published by API and worker", () => {
    expect(busEventDefs.find(({ type }) => type === "wallet.changed")?.producer).toEqual(["api", "worker"]);
  });

  test("meetup RSVP changes are published by API", () => {
    expect(busEventDefs.find(({ type }) => type === "meetup.rsvp_changed")?.producer).toBe("api");
  });

  test("the union covers every definition, each event has an example", () => {
    expect(BusEvent.options.map((o): string => o.shape.type.value).sort()).toEqual(
      busEventDefs.map((d) => d.type).sort(),
    );
    expect(Object.keys(busExamples).sort()).toEqual(busEventDefs.map((d) => d.type).sort());
  });
  for (const d of busEventDefs) {
    test(`${d.type}: valid, round-trips through the Redis Stream fields`, () => {
      const ex = (busExamples as Record<string, BusEvent>)[d.type] as BusEvent;
      expect(d.schema.safeParse(ex).success).toBe(true);
      const fields = toStreamFields(ex);
      expect(fields.type).toBe(d.type);
      expect(parseStreamFields(fields)).toEqual(ex);
      expect(BusEvent.safeParse({ ...ex, v: ex.v === 1 ? 2 : 1 }).success).toBe(false);
      expect(BusEvent.safeParse({ ...ex, data: {} }).success).toBe(d.type === "space.deleted");
    });
  }
});

test("a playable MP4 at the provider limit keeps its metadata and stop reason (F-MED-11)", () => {
  const ended = busExamples["recording.egress_ended"];
  const stopped = busExamples["recording.stopped"];
  const result = { ...ended, data: { ...ended.data, outcome: "limit_reached" as const } };
  const stop = { ...stopped, data: { ...stopped.data, reason: "limit_reached" as const, byUserId: null } };
  for (const event of [result, stop]) {
    expect(parseStreamFields(toStreamFields(event))).toEqual(event);
  }
  expect(BusEvent.safeParse({ ...ended, data: { ...ended.data, outcome: "time_limit" } }).success).toBe(
    false,
  );
  expect(BusEvent.safeParse({ ...stopped, data: { ...stopped.data, reason: "complete" } }).success).toBe(
    false,
  );
});
