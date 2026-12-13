import { expect, test } from "bun:test";
import { Id } from "@xom/protocol";
import { spaceLevelChangedBusEventId } from "#src/economy/fund-publication.ts";

test("space level event identity is a stable UUIDv7 distinct from the wallet event", async () => {
  const entry = "019453ca-4c00-7f12-8034-56789abcdef0";
  const otherEntry = "019453ca-4c00-7f12-8034-56789abcdef1";
  const eventId = await spaceLevelChangedBusEventId(entry);

  expect(eventId).toBe("019453ca-4c00-74c0-8912-f1626a057fa1");
  expect(Id.parse(eventId)).toBe(eventId);
  expect(eventId).not.toBe(entry);
  expect(await spaceLevelChangedBusEventId(entry)).toBe(eventId);
  expect(await spaceLevelChangedBusEventId(otherEntry)).not.toBe(eventId);
});
