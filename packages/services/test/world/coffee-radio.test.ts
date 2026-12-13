import { expect, test } from "bun:test";
import { COFFEE_STATION } from "@xom/core/sim";
import { createSpace, loadCoffeeRadio, setCoffeeRadio } from "#src/index.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp } = useServices("coffee_radio");

test("a coffee radio stores the server start time through repeated updates and reloads", async () => {
  const { user } = await signUp("coffee");
  const space = await createSpace(deps, user.id, {
    name: "Coffee",
    description: "",
    templateKey: "team_office",
    visibility: "private",
  });
  const item = await loadCoffeeRadio(deps, space.spaceId);
  if (!item) throw new Error("Coffee radio was not installed");
  expect(item.state).toMatchObject({ playing: false, stationKey: COFFEE_STATION, startedAt: null });
  await setCoffeeRadio(deps, space.spaceId, item.spaceItemId, true, () => 1_000);
  await setCoffeeRadio(deps, space.spaceId, item.spaceItemId, true, () => 1_500);
  expect((await loadCoffeeRadio(deps, space.spaceId))?.state).toMatchObject({
    playing: true,
    startedAt: 1_000,
  });
  expect(
    await setCoffeeRadio(deps, Bun.randomUUIDv7(), item.spaceItemId, false, () => 2_000),
  ).toBeUndefined();
  await setCoffeeRadio(deps, space.spaceId, item.spaceItemId, false, () => 2_000);
  expect((await loadCoffeeRadio(deps, space.spaceId))?.state).toMatchObject({
    playing: false,
    startedAt: null,
  });
  await setCoffeeRadio(deps, space.spaceId, item.spaceItemId, true, () => 3_000);
  expect((await loadCoffeeRadio(deps, space.spaceId))?.state).toMatchObject({
    playing: true,
    startedAt: 3_000,
  });
});
