import { describe, expect, test } from "bun:test";
import type { ObjectMeta, SignedGetOptions } from "@xom/core/ports/object-store";
import { radioPlayhead } from "@xom/core/rules/radio-playlist";
import { RadioDiscAudio, RadioPlaylist } from "@xom/protocol";
import { and, eq } from "drizzle-orm";
import {
  addRadioDiscTrack,
  adjustWallet,
  completeRadioTrack,
  createRadioTrack,
  createSpace,
  deleteRadioTrack,
  getRadioDiscAudio,
  getRadioTrackStream,
  listRadioDiscs,
  listRadioTracks,
  loadCoffeeRadio,
  orderRadioTracks,
  purchaseRadioDisc,
  purgeExpiredRadioTracks,
  refreshCoffeeRadioPlaylist,
  setCoffeeRadio,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, objectStore, codeOf } = useServices("economy_radio_discs");

async function fixture(coins = 200, withRadio = false) {
  const owner = await makeUser(deps.db, "owner");
  const admin = await makeUser(deps.db, "admin");
  const member = await makeUser(deps.db, "member");
  const outsider = await makeUser(deps.db, "outside");
  const spaceId = withRadio
    ? (
        await createSpace(deps, owner, {
          name: "Radio",
          description: "",
          templateKey: "team_office",
          visibility: "private",
        })
      ).spaceId
    : await makeSpace(deps.db, owner);
  const otherSpace = await makeSpace(deps.db, outsider);
  const discId = Bun.randomUUIDv7();
  await deps.db.insert(schema.spaceMembers).values([
    { spaceId, userId: admin, role: "admin" },
    { spaceId, userId: member, role: "member" },
  ]);
  await deps.db.insert(schema.radioDiscs).values({
    id: discId,
    title: "Test disc",
    artist: "Test artist",
    price: 100,
    previewDurationMs: 20_000,
    rightsReference: "synthetic test recording",
    onSale: true,
  });
  await adjustWallet(deps, {
    owner: { spaceId },
    currency: "coin",
    delta: coins,
    idempotencyKey: `seed:${spaceId}`,
  });
  return { owner, admin, member, outsider, spaceId, otherSpace, discId, confirmedPrice: 100 };
}

describe("premium radio discs", () => {
  test("two buyers and a retry debit the shared fund only once", async () => {
    const f = await fixture();
    const input = { spaceId: f.spaceId, discId: f.discId, confirmedPrice: f.confirmedPrice };
    const key = Bun.randomUUIDv7();
    const [a, b] = await Promise.all([
      purchaseRadioDisc(deps, f.owner, key, input),
      purchaseRadioDisc(deps, f.admin, Bun.randomUUIDv7(), input),
    ]);
    expect([a.alreadyOwned, b.alreadyOwned].sort()).toEqual([false, true]);
    expect((await purchaseRadioDisc(deps, f.owner, key, input)).alreadyOwned).toBe(true);
    const [wallet] = await deps.db
      .select()
      .from(schema.wallets)
      .where(and(eq(schema.wallets.spaceId, f.spaceId), eq(schema.wallets.currency, "coin")));
    expect(wallet?.balance).toBe(100);
    const unlocks = await deps.db
      .select()
      .from(schema.radioDiscUnlocks)
      .where(eq(schema.radioDiscUnlocks.spaceId, f.spaceId));
    expect(unlocks).toHaveLength(1);
    const catalog = await listRadioDiscs(deps, f.spaceId, f.member);
    expect(catalog.canPurchase).toBe(false);
    expect(catalog.discs.find((d) => d.discId === f.discId)?.owned).toBe(true);
  });

  test("rejects non-admin, stale price and insufficient balance without an unlock", async () => {
    const f = await fixture(50);
    const input = { spaceId: f.spaceId, discId: f.discId, confirmedPrice: f.confirmedPrice };
    await expect(purchaseRadioDisc(deps, f.member, Bun.randomUUIDv7(), input)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      purchaseRadioDisc(deps, f.owner, Bun.randomUUIDv7(), { ...input, confirmedPrice: 99 }),
    ).rejects.toMatchObject({ code: "conflict" });
    await expect(purchaseRadioDisc(deps, f.owner, Bun.randomUUIDv7(), input)).rejects.toMatchObject({
      code: "insufficient_funds",
    });
    const unlocks = await deps.db
      .select()
      .from(schema.radioDiscUnlocks)
      .where(eq(schema.radioDiscUnlocks.spaceId, f.spaceId));
    expect(unlocks).toHaveLength(0);
  });

  test("owned discs can be removed and added again without another debit or storage deletion", async () => {
    const f = await fixture();
    const { spaceId, discId, owner, admin, member, outsider } = f;
    const add = (user: string) => addRadioDiscTrack(deps, user, spaceId, discId);
    const catalogEntry = async () =>
      (await listRadioDiscs(deps, spaceId, member)).discs.find((d) => d.discId === discId);
    expect(await codeOf(add(owner))).toBe("forbidden");
    await purchaseRadioDisc(deps, owner, Bun.randomUUIDv7(), f);
    expect(await codeOf(add(admin))).toBe("conflict");
    await deps.db
      .update(schema.radioDiscs)
      .set({ durationMs: 45_000, onSale: false })
      .where(eq(schema.radioDiscs.id, discId));
    expect(await catalogEntry()).toMatchObject({ owned: true, inPlaylist: false });
    expect((await listRadioDiscs(deps, f.otherSpace, outsider)).discs.some((d) => d.discId === discId)).toBe(
      false,
    );
    expect(await codeOf(add(member))).toBe("forbidden");
    expect(await codeOf(add(outsider))).toBe("forbidden");
    const [first, retry] = await Promise.all([add(owner), add(admin)]);
    expect(first).toEqual(retry);
    expect(first.items).toHaveLength(2);
    const track = first.items[1];
    if (track?.kind !== "disc") throw new Error("Missing disc track");
    expect(track).toMatchObject({ discId, position: 1, artist: "Test artist", durationMs: 45_000 });
    expect(await catalogEntry()).toMatchObject({ owned: true, inPlaylist: true });
    expect(await codeOf(completeRadioTrack(deps, owner, track.trackId))).toBe("forbidden");
    expect(await codeOf(getRadioTrackStream(deps, outsider, track.trackId))).toBe("forbidden");
    expect(await codeOf(deleteRadioTrack(deps, member, track.trackId))).toBe("forbidden");
    const mp3 = `radio-discs/${discId}/full.mp3`;
    const aac = `radio-discs/${discId}/full.m4a`;
    try {
      await objectStore.put(mp3, new Uint8Array([1]), { contentType: "audio/mpeg" });
      await objectStore.put(aac, new Uint8Array([2]), { contentType: "audio/mp4" });
      const audio = RadioDiscAudio.parse(await getRadioTrackStream(deps, member, track.trackId));
      expect(audio.aacUrl).toBeDefined();
      expect(Date.parse(audio.expiresAt) - deps.clock.now().getTime()).toBe(900_000);
      await deleteRadioTrack(deps, admin, track.trackId);
      expect(await codeOf(getRadioTrackStream(deps, member, track.trackId))).toBe("not_found");
      expect(await catalogEntry()).toMatchObject({ owned: true, inPlaylist: false });
      const again = await add(owner);
      expect(again.items[1]?.trackId).not.toBe(track.trackId);
      const future = new Date(deps.clock.now().getTime() + 31 * 86_400_000);
      await purgeExpiredRadioTracks({ ...deps, clock: { now: () => future } });
      expect(await objectStore.head(mp3)).toBeTruthy();
      expect(await objectStore.head(aac)).toBeTruthy();
      expect(await listRadioTracks(deps, member, spaceId)).toEqual(again);
      const [wallet] = await deps.db
        .select()
        .from(schema.wallets)
        .where(and(eq(schema.wallets.spaceId, spaceId), eq(schema.wallets.currency, "coin")));
      expect(wallet?.balance).toBe(100);
    } finally {
      await objectStore.delete(mp3);
      await objectStore.delete(aac);
    }
  });

  test("adding a disc beyond twenty uploads and reordering it keeps both listeners at the same offset", async () => {
    const f = await fixture(200, true);
    const { spaceId, discId, owner, member } = f;
    await deps.db
      .update(schema.radioDiscs)
      .set({ durationMs: 45_000 })
      .where(eq(schema.radioDiscs.id, discId));
    await purchaseRadioDisc(deps, owner, Bun.randomUUIDv7(), f);
    const uploads = Array.from({ length: 20 }, (_, index) => ({
      id: Bun.randomUUIDv7(),
      spaceId,
      title: "Upload",
      objectKey: `spaces/${spaceId}/radio/${index}.mp3`,
      mimeType: "audio/mpeg" as const,
      sizeBytes: 400,
      durationMs: 10_000,
      position: index + 1,
      uploadedBy: owner,
    }));
    await deps.db.insert(schema.radioTracks).values(uploads);
    const start = 1_000_000;
    const initial = await refreshCoffeeRadioPlaylist(deps, spaceId, () => start);
    if (!initial) throw new Error("Missing radio");
    await setCoffeeRadio(deps, spaceId, initial.radio.spaceItemId, true, () => start);
    const now = start + 137_484 + 19 * 10_000 + 2_000;
    const appended = RadioPlaylist.parse(await addRadioDiscTrack(deps, owner, spaceId, discId));
    expect(appended.items).toHaveLength(22);
    const last = appended.items.at(-1);
    if (last?.kind !== "disc") throw new Error("Missing disc");
    expect(
      await codeOf(
        createRadioTrack(deps, owner, spaceId, { title: "Extra", mimeType: "audio/mpeg", sizeBytes: 400 }),
      ),
    ).toBe("conflict");
    expect((await refreshCoffeeRadioPlaylist(deps, spaceId, () => now))?.radio.state).toMatchObject({
      startedAt: start,
      playlistRevision: appended.playlistRevision,
    });
    const ordered = await orderRadioTracks(deps, owner, spaceId, [last.trackId, ...uploads.map((t) => t.id)]);
    await refreshCoffeeRadioPlaylist(deps, spaceId, () => now);
    for (const listener of [owner, member]) {
      const playlist = await listRadioTracks(deps, listener, spaceId);
      const state = (await loadCoffeeRadio(deps, spaceId))?.state;
      if (state?.function !== "radio" || state.startedAt === null) throw new Error("Radio stopped");
      expect(state.playlistRevision).toBe(ordered.playlistRevision);
      expect(state.startedAt).toBe(start - 45_000);
      const tracks = playlist.items.map(({ trackId, durationMs }) => ({ key: trackId, durationMs }));
      expect(radioPlayhead(tracks, state.startedAt, now)).toMatchObject({
        track: { key: uploads.at(-1)?.id },
        offsetMs: 2_000,
      });
    }
    await setCoffeeRadio(deps, spaceId, initial.radio.spaceItemId, true, () => now, {
      actorId: member,
      revision: ordered.playlistRevision,
      startedAt: start - 45_000,
      control: { action: "select", trackId: last.trackId },
    });
    for (const listener of [owner, member]) {
      const playlist = await listRadioTracks(deps, listener, spaceId);
      const state = (await loadCoffeeRadio(deps, spaceId))?.state;
      if (state?.function !== "radio" || state.startedAt === null) throw new Error("Radio stopped");
      const tracks = playlist.items.map(({ trackId, durationMs }) => ({ key: trackId, durationMs }));
      expect(radioPlayhead(tracks, state.startedAt, now + 3500)).toMatchObject({
        track: { key: last.trackId },
        offsetMs: 3500,
      });
    }
  });

  test("preview and full audio are separate and full audio stays scoped", async () => {
    const f = await fixture();
    const signed: Record<string, SignedGetOptions> = {};
    const checked: string[] = [];
    let aac: ObjectMeta | null = { sizeBytes: 42, contentType: "audio/mp4" };
    const base = `radio-discs/${f.discId}`;
    const audioDeps = {
      db: deps.db,
      objectStore: {
        ...deps.objectStore,
        presignPut: deps.objectStore.presignPut.bind(deps.objectStore),
        readHead: deps.objectStore.readHead.bind(deps.objectStore),
        delete: deps.objectStore.delete.bind(deps.objectStore),
        head: async (key: string) => {
          checked.push(key);
          return key.endsWith(".m4a") ? aac : { sizeBytes: 42, contentType: "audio/mpeg" };
        },
        presignGet: async (key: string, options: SignedGetOptions) => {
          signed[key] = options;
          return { url: `https://example.test/${key}`, expiresAt: new Date() };
        },
      },
    };
    const preview = RadioDiscAudio.parse(
      await getRadioDiscAudio(audioDeps, f.member, f.spaceId, f.discId, "preview"),
    );
    expect(preview.url).toBe(`https://example.test/${base}/preview.mp3`);
    expect(preview.aacUrl).toBe(`https://example.test/${base}/preview.m4a`);
    await expect(getRadioDiscAudio(audioDeps, f.member, f.spaceId, f.discId, "full")).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      getRadioDiscAudio(audioDeps, f.outsider, f.spaceId, f.discId, "preview"),
    ).rejects.toMatchObject({ code: "forbidden" });
    await purchaseRadioDisc(deps, f.owner, Bun.randomUUIDv7(), {
      spaceId: f.spaceId,
      discId: f.discId,
      confirmedPrice: f.confirmedPrice,
    });
    await expect(
      getRadioDiscAudio(audioDeps, f.outsider, f.otherSpace, f.discId, "full"),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(checked).toEqual([`${base}/preview.mp3`, `${base}/preview.m4a`]);
    const full = RadioDiscAudio.parse(
      await getRadioDiscAudio(audioDeps, f.member, f.spaceId, f.discId, "full"),
    );
    expect(full.url).toBe(`https://example.test/${base}/full.mp3`);
    expect(full.aacUrl).toBe(`https://example.test/${base}/full.m4a`);
    const inline = { contentDisposition: "inline" };
    expect(signed).toEqual({
      [`${base}/preview.mp3`]: { ...inline, contentType: "audio/mpeg", ttlSeconds: 120 },
      [`${base}/preview.m4a`]: { ...inline, contentType: "audio/mp4", ttlSeconds: 120 },
      [`${base}/full.mp3`]: { ...inline, contentType: "audio/mpeg", ttlSeconds: 900 },
      [`${base}/full.m4a`]: { ...inline, contentType: "audio/mp4", ttlSeconds: 900 },
    });
    for (const invalid of [
      null,
      { sizeBytes: 0, contentType: "audio/mp4" },
      { sizeBytes: 42, contentType: "audio/mpeg" },
    ]) {
      aac = invalid;
      const fallback = RadioDiscAudio.parse(
        await getRadioDiscAudio(audioDeps, f.member, f.spaceId, f.discId, "preview"),
      );
      expect(fallback.url).toBe(preview.url);
      expect(fallback).not.toHaveProperty("aacUrl");
    }
  });
});
