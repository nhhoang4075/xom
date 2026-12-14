import { describe, expect, test } from "bun:test";
import type { ObjectMeta, SignedGetOptions } from "@xom/core/ports/object-store";
import { RadioDiscAudio } from "@xom/protocol";
import { and, eq } from "drizzle-orm";
import { adjustWallet, getRadioDiscAudio, listRadioDiscs, purchaseRadioDisc } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("economy_radio_discs");

async function fixture(coins = 200) {
  const owner = await makeUser(deps.db, "owner");
  const admin = await makeUser(deps.db, "admin");
  const member = await makeUser(deps.db, "member");
  const outsider = await makeUser(deps.db, "outside");
  const spaceId = await makeSpace(deps.db, owner);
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
