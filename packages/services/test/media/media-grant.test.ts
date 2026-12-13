import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import {
  acceptInvite,
  createInvite,
  createMediaToken,
  createSpace,
  openZoneVisit,
  removeFromMediaRoom,
  signMediaGrant,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, media, signUp, codeOf } = useServices("media_grant");

async function newSpace(label: string) {
  const owner = await signUp(label);
  const s = await createSpace(deps, owner.user.id, {
    name: label,
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const zoneRows = await deps.db.select().from(schema.zones).where(eq(schema.zones.spaceId, s.spaceId));
  return { owner, spaceId: s.spaceId, zone: zoneRows[0]!, zones: zoneRows };
}

async function join(
  owner: { user: { id: string } },
  spaceId: string,
  role: "member" | "guest",
  label: string,
) {
  const u = await signUp(label);
  const inv = await createInvite(deps, owner.user.id, spaceId, { role, maxUses: null, expiresInHours: 1 });
  await acceptInvite(deps, u.user.id, inv.code);
  return u;
}

const enter = (spaceId: string, zoneId: string, userId: string) =>
  openZoneVisit(deps.db, { id: Bun.randomUUIDv7(), spaceId, zoneId, userId, at: new Date() });

describe("removeFromMediaRoom", () => {
  test("asks the provider to remove the user and revoke tokens up to the second of the call", async () => {
    await removeFromMediaRoom(deps, {
      mediaRoom: "zone-z",
      userId: "u-1",
      atMs: 1_796_612_400_250,
    });
    expect(media.removed.at(-1)).toEqual({
      mediaRoom: "zone-z",
      identity: "u-1",
      revokeBeforeMs: 1_796_612_401_000,
    });
  });
});

describe("signMediaGrant", () => {
  test("token lives 10 minutes from now; identity is the user id, name the display name", async () => {
    const out = await signMediaGrant(deps, {
      mediaRoom: "space-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f",
      userId: "u-1",
      displayName: "Thanh",
      zoneMode: null,
      onStage: false,
    });
    expect(out.expiresAt).toBe(new Date(clock.now().getTime() + 600 * 1000).toISOString());
    expect(out.canPublish).toBe(true);
    expect(out.mediaRoom).toBe("space-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f");
    const last = media.signed.at(-1)!;
    expect(last.identity).toBe("u-1");
    expect(last.name).toBe("Thanh");
    expect(last.ttlSeconds).toBe(600);
    expect(last.canPublishScreenShare).toBe(false);
  });

  test("screen sharing is granted only in a zone room where the user can publish", async () => {
    const base = { mediaRoom: "zone-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f", userId: "u", displayName: "n" };
    await signMediaGrant(deps, { ...base, zoneMode: "talk", onStage: false });
    expect(media.signed.at(-1)?.canPublishScreenShare).toBe(true);
    await signMediaGrant(deps, { ...base, zoneMode: "quiet", onStage: false });
    expect(media.signed.at(-1)?.canPublishScreenShare).toBe(false);
    await signMediaGrant(deps, {
      ...base,
      mediaRoom: "space-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f",
      zoneMode: null,
      onStage: false,
    });
    expect(media.signed.at(-1)?.canPublishScreenShare).toBe(false);
  });

  test("canPublish: talk true, quiet false, stage only on the stage", async () => {
    const base = { mediaRoom: "zone-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f", userId: "u", displayName: "n" };
    expect((await signMediaGrant(deps, { ...base, zoneMode: "talk", onStage: false })).canPublish).toBe(true);
    expect((await signMediaGrant(deps, { ...base, zoneMode: "quiet", onStage: true })).canPublish).toBe(
      false,
    );
    expect((await signMediaGrant(deps, { ...base, zoneMode: "stage", onStage: false })).canPublish).toBe(
      false,
    );
    expect((await signMediaGrant(deps, { ...base, zoneMode: "stage", onStage: true })).canPublish).toBe(true);
  });
});

describe("createMediaToken", () => {
  test("space room: a member and a guest get a token, a stranger does not", async () => {
    const { owner, spaceId } = await newSpace("media-space");
    const guest = await join(owner, spaceId, "guest", "media-guest");
    const stranger = await signUp("media-stranger");
    const room = `space-${spaceId}` as const;
    const a = await createMediaToken(deps, owner.user.id, spaceId, { mediaRoom: room });
    expect(a.mediaRoom).toBe(room);
    expect(a.canPublish).toBe(true);
    const g = await createMediaToken(deps, guest.user.id, spaceId, { mediaRoom: room });
    expect(g.mediaRoom).toBe(room);
    expect(await codeOf(createMediaToken(deps, stranger.user.id, spaceId, { mediaRoom: room }))).toBe(
      "not_found",
    );
  });

  test("space room id must equal the path space id", async () => {
    const one = await newSpace("media-one");
    const two = await newSpace("media-two");
    expect(
      await codeOf(
        createMediaToken(deps, one.owner.user.id, one.spaceId, { mediaRoom: `space-${two.spaceId}` }),
      ),
    ).toBe("validation_failed");
  });

  test("zone room: needs an open zone visit; leaving the zone closes the door", async () => {
    const { owner, spaceId, zone } = await newSpace("media-zone");
    const room = `zone-${zone.id}` as const;
    expect(await codeOf(createMediaToken(deps, owner.user.id, spaceId, { mediaRoom: room }))).toBe(
      "forbidden",
    );
    await enter(spaceId, zone.id, owner.user.id);
    const out = await createMediaToken(deps, owner.user.id, spaceId, { mediaRoom: room });
    expect(out.mediaRoom).toBe(room);
    expect(out.canPublish).toBe(true);
    await deps.db
      .update(schema.zoneVisits)
      .set({ leftAt: new Date() })
      .where(eq(schema.zoneVisits.userId, owner.user.id));
    expect(await codeOf(createMediaToken(deps, owner.user.id, spaceId, { mediaRoom: room }))).toBe(
      "forbidden",
    );
  });

  test("zone of another space or an unknown zone: not_found", async () => {
    const one = await newSpace("media-x1");
    const two = await newSpace("media-x2");
    expect(
      await codeOf(
        createMediaToken(deps, one.owner.user.id, one.spaceId, { mediaRoom: `zone-${two.zone.id}` }),
      ),
    ).toBe("not_found");
    expect(
      await codeOf(
        createMediaToken(deps, one.owner.user.id, one.spaceId, {
          mediaRoom: "zone-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f",
        }),
      ),
    ).toBe("not_found");
  });

  test("quiet zone: canPublish false; stage zone: false because nobody is recorded on the stage", async () => {
    const { owner, spaceId, zones } = await newSpace("media-modes");
    const [quiet, stage] = [zones[0]!, zones[1]!];
    await deps.db.update(schema.zones).set({ mode: "quiet" }).where(eq(schema.zones.id, quiet.id));
    await deps.db.update(schema.zones).set({ mode: "stage" }).where(eq(schema.zones.id, stage.id));
    await enter(spaceId, quiet.id, owner.user.id);
    expect(
      (await createMediaToken(deps, owner.user.id, spaceId, { mediaRoom: `zone-${quiet.id}` })).canPublish,
    ).toBe(false);
    await enter(spaceId, stage.id, owner.user.id);
    expect(
      (await createMediaToken(deps, owner.user.id, spaceId, { mediaRoom: `zone-${stage.id}` })).canPublish,
    ).toBe(false);
  });
});
