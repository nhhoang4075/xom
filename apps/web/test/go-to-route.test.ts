import { expect, test } from "bun:test";
import { goToHref, readGoToRoute } from "#src/lib/go-to-route.ts";

const spaceId = "0194ef12-9a6b-7b39-ae29-31e62581c26d";
const zoneId = "0194ef12-9a6b-7b39-ae29-31e62581c26e";

test("a go-to link carries the room and is cleaned once read", () => {
  expect(readGoToRoute(goToHref(spaceId, zoneId))).toEqual({ zoneId, cleanHref: `/s/${spaceId}` });
  expect(readGoToRoute(`https://xom.test/s/${spaceId}?board=1&goTo=${zoneId}#map`)).toEqual({
    zoneId,
    cleanHref: `/s/${spaceId}?board=1#map`,
  });
});

test("a go-to link with an invalid room is cleaned without a room", () => {
  expect(readGoToRoute(`/s/${spaceId}?goTo=stage`)).toEqual({ zoneId: null, cleanHref: `/s/${spaceId}` });
});
