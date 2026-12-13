import { expect, test } from "bun:test";
import { COFFEE_STATION } from "@xom/core/sim";
import { schema } from "@xom/db";
import {
  createSpace,
  deleteRadioTrack,
  loadCoffeeRadio,
  orderRadioTracks,
  refreshCoffeeRadioPlaylist,
  setCoffeeRadio,
} from "#src/index.ts";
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

test("a rebuilt radio runtime preserves track and offset, then wraps after removal", async () => {
  const { user } = await signUp("radio_timeline");
  const space = await createSpace(deps, user.id, {
    name: "Radio timeline",
    description: "",
    templateKey: "team_office",
    visibility: "private",
  });
  const one = Bun.randomUUIDv7();
  const two = Bun.randomUUIDv7();
  await deps.db.insert(schema.radioTracks).values([
    {
      id: one,
      spaceId: space.spaceId,
      title: "One",
      objectKey: `radio/${one}.mp3`,
      mimeType: "audio/mpeg",
      sizeBytes: 420,
      durationMs: 10_000,
      position: 1,
      uploadedBy: user.id,
    },
    {
      id: two,
      spaceId: space.spaceId,
      title: "Two",
      objectKey: `radio/${two}.mp3`,
      mimeType: "audio/mpeg",
      sizeBytes: 420,
      durationMs: 20_000,
      position: 2,
      uploadedBy: user.id,
    },
  ]);
  const start = 1_000_000;
  const initial = await refreshCoffeeRadioPlaylist(deps, space.spaceId, () => start);
  if (!initial) throw new Error("Coffee radio was not installed");
  await setCoffeeRadio(deps, space.spaceId, initial.radio.spaceItemId, true, () => start);

  const now = start + 137_484 + 2_000;
  const ordered = await orderRadioTracks(deps, user.id, space.spaceId, [two, one]);
  const refreshed = await refreshCoffeeRadioPlaylist(deps, space.spaceId, () => now);
  expect(refreshed?.radio.state).toMatchObject({
    startedAt: start - 20_000,
    playlistRevision: ordered.playlistRevision,
  });
  expect((await refreshCoffeeRadioPlaylist(deps, space.spaceId, () => now + 10))?.radio.state).toEqual(
    refreshed?.radio.state,
  );
  expect(refreshed?.radio.state).not.toHaveProperty("playlistTimeline");
  await deleteRadioTrack(deps, user.id, one);
  expect((await refreshCoffeeRadioPlaylist(deps, space.spaceId, () => now))?.radio.state).toMatchObject({
    startedAt: now,
  });
});
