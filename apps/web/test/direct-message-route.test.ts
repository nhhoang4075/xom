import { describe, expect, test } from "bun:test";
import { readDirectMessageRoute } from "#src/lib/direct-message-route.ts";

const userId = "0197a111-2222-7333-8444-555555555555";
const firstSpaceId = "0197a111-2222-7333-8444-666666666666";

describe("direct message routes", () => {
  test("reads the target and removes only the direct message parameter", () => {
    expect(
      readDirectMessageRoute(`https://xom.app/s/${firstSpaceId}?board=board-id&dm=${userId}#canvas`),
    ).toEqual({
      userId,
      hadParameter: true,
      cleanHref: `/s/${firstSpaceId}?board=board-id#canvas`,
    });
  });

  test("rejects malformed IDs and still returns a clean URL", () => {
    expect(readDirectMessageRoute(`/s/${firstSpaceId}?dm=not-an-id`)).toEqual({
      userId: null,
      hadParameter: true,
      cleanHref: `/s/${firstSpaceId}`,
    });
  });
});
