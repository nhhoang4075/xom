import { expect, test } from "bun:test";
import { schema } from "@xom/db";
import {
  completeRadioTrack,
  createRadioTrack,
  deleteRadioTrack,
  getRadioTrackStream,
  listRadioTracks,
  orderRadioTracks,
  purgeExpiredRadioTracks,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, codeOf, objectStore } = useServices("radio_tracks");

test("private radio track upload, playback, reorder and purge", async () => {
  const owner = await makeUser(deps.db, "owner");
  const member = await makeUser(deps.db, "member");
  const guest = await makeUser(deps.db, "guest");
  const outsider = await makeUser(deps.db, "outside");
  const spaceId = await makeSpace(deps.db, owner);
  await deps.db.insert(schema.spaceMembers).values([
    { spaceId, userId: member, role: "member" },
    { spaceId, userId: guest, role: "guest" },
  ]);

  const mp3 = new Uint8Array(417 * 500);
  for (let i = 0; i < 500; i++) mp3.set([0xff, 0xfb, 0x90, 0x00], i * 417);
  const input = { title: "Fixture", mimeType: "audio/mpeg" as const, sizeBytes: mp3.length };
  const create = () => createRadioTrack(deps, owner, spaceId, input);
  expect(await codeOf(createRadioTrack(deps, member, spaceId, input))).toBe("forbidden");
  expect(await codeOf(listRadioTracks(deps, guest, spaceId))).toBe("forbidden");

  const one = await create();
  const two = await create();
  expect(await codeOf(getRadioTrackStream(deps, member, one.trackId))).toBe("not_found");
  for (const track of [one, two]) {
    const staging = `radio-staging/spaces/${spaceId}/radio/${track.trackId}.mp3`;
    await objectStore.put(staging, mp3, {
      contentType: input.mimeType,
    });
    expect((await completeRadioTrack(deps, owner, track.trackId)).durationMs).toBeGreaterThan(10_000);
    expect(await objectStore.head(staging)).toBeFalsy();
    expect((await completeRadioTrack(deps, owner, track.trackId)).trackId).toBe(track.trackId);
  }

  const initial = await listRadioTracks(deps, member, spaceId);
  expect(initial.items.map((item) => item.trackId)).toEqual(["chill-lofi", one.trackId, two.trackId]);
  const audio = await getRadioTrackStream(deps, member, one.trackId);
  expect(audio.url).not.toContain("radio-staging");
  expect(Date.parse(audio.expiresAt) - deps.clock.now().getTime()).toBe(3_600_000);
  expect(await codeOf(getRadioTrackStream(deps, outsider, one.trackId))).toBe("forbidden");

  const updated = await orderRadioTracks(deps, owner, spaceId, [two.trackId, one.trackId]);
  expect(updated.items.map((item) => item.trackId)).toEqual(["chill-lofi", two.trackId, one.trackId]);
  expect(updated.playlistRevision).not.toBe(initial.playlistRevision);
  expect(await codeOf(orderRadioTracks(deps, owner, spaceId, [two.trackId, two.trackId]))).toBe("conflict");
  await deleteRadioTrack(deps, owner, one.trackId);
  expect(await codeOf(getRadioTrackStream(deps, member, one.trackId))).toBe("not_found");
  await create();
  const future = new Date(deps.clock.now().getTime() + 31 * 86400_000);
  expect(await purgeExpiredRadioTracks({ ...deps, clock: { now: () => future } })).toEqual({ purged: 2 });
  expect((await dbTracks()).map((row) => row.id)).toEqual([two.trackId]);
});

function dbTracks() {
  return deps.db.select({ id: schema.radioTracks.id }).from(schema.radioTracks);
}
