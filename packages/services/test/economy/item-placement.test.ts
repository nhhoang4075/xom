import { expect, test } from "bun:test";
import { getFurniture } from "@xom/core/catalog/items";
import { eq } from "drizzle-orm";
import { validateItemPlacement } from "#src/economy/item-placement.ts";
import { createSpace } from "#src/spaces/spaces.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp } = useServices("economy_placement");

test("real map validation resolves the persisted zone and refuses a door tile", async () => {
  const owner = await signUp("placementowner");
  const space = await createSpace(deps, owner.user.id, {
    name: "Placement Test",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const rows = await deps.db.select().from(schema.zones).where(eq(schema.zones.spaceId, space.spaceId));
  const meetingZone = rows.find((zone) => zone.zoneKey === "meeting-a");
  const projector = getFurniture("projector");
  const radio = getFurniture("radio");
  if (!meetingZone || !projector || !radio) throw new Error("Placement test fixtures are missing.");

  await expect(
    validateItemPlacement(deps, {
      spaceId: space.spaceId,
      item: projector,
      placement: { tx: 9, ty: 4, dir: "down" },
    }),
  ).resolves.toBe(meetingZone.id);
  await expect(
    validateItemPlacement(deps, {
      spaceId: space.spaceId,
      item: radio,
      placement: { tx: 6, ty: 13, dir: "down" },
    }),
  ).rejects.toMatchObject({ code: "validation_failed", details: { reason: "door" } });
});
