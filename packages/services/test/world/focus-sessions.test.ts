import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { closeStaleFocusSessions, createSpace, touchOpenFocusSessions, writeFactBatch } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp } = useServices("world_focus_sessions");

describe("focus_sessions fact persistence", () => {
  test("writes focus_started, focus_confirmed, focus_ended and replaces stale open sessions", async () => {
    const user = await signUp("focususer");
    const space = await createSpace(deps, user.user.id, {
      name: "Xóm Tập Trung",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const s1 = Bun.randomUUIDv7();
    const s2 = Bun.randomUUIDv7();
    const t0 = 1_700_000_000_000;

    await writeFactBatch(deps, () => Bun.randomUUIDv7(), [
      {
        spaceId: space.spaceId,
        fact: {
          kind: "focus_started",
          focusSessionId: s1,
          userId: user.user.id,
          rhythm: "25_5",
          zoneId: null,
          startedAt: t0,
        },
      },
      {
        spaceId: space.spaceId,
        fact: {
          kind: "focus_confirmed",
          focusSessionId: s1,
          userId: user.user.id,
          lastConfirmedAt: t0 + 60 * 60_000,
        },
      },
    ]);

    const [row1Open] = await deps.db
      .select()
      .from(schema.focusSessions)
      .where(eq(schema.focusSessions.id, s1));
    expect(row1Open?.endedAt).toBeNull();
    expect(row1Open?.lastConfirmedAt.getTime()).toBe(t0 + 60 * 60_000);

    await writeFactBatch(deps, () => Bun.randomUUIDv7(), [
      {
        spaceId: space.spaceId,
        fact: {
          kind: "focus_started",
          focusSessionId: s2,
          userId: user.user.id,
          rhythm: "free",
          zoneId: null,
          startedAt: t0 + 65 * 60_000,
        },
      },
    ]);

    const [row1Replaced] = await deps.db
      .select()
      .from(schema.focusSessions)
      .where(eq(schema.focusSessions.id, s1));
    expect(row1Replaced?.endReason).toBe("replaced");
    expect(row1Replaced?.endedAt?.getTime()).toBe(t0 + 65 * 60_000);

    await writeFactBatch(deps, () => Bun.randomUUIDv7(), [
      {
        spaceId: space.spaceId,
        fact: {
          kind: "focus_ended",
          focusSessionId: s2,
          userId: user.user.id,
          rhythm: "free",
          startedAt: t0 + 65 * 60_000,
          endedAt: t0 + 95 * 60_000,
          focusedSeconds: 1800,
          focusedMinutes: 30,
          reason: "stopped",
        },
      },
    ]);

    const [row2Closed] = await deps.db
      .select()
      .from(schema.focusSessions)
      .where(eq(schema.focusSessions.id, s2));
    expect(row2Closed?.endReason).toBe("stopped");
    expect(row2Closed?.focusedSeconds).toBe(1800);
  });

  test("closeStaleFocusSessions closes orphaned open sessions as disconnected", async () => {
    const user = await signUp("stalefocus");
    const space = await createSpace(deps, user.user.id, {
      name: "Xóm Stale",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const sid = Bun.randomUUIDv7();
    const t0 = 1_700_000_000_000;
    await writeFactBatch(deps, () => Bun.randomUUIDv7(), [
      {
        spaceId: space.spaceId,
        fact: {
          kind: "focus_started",
          focusSessionId: sid,
          userId: user.user.id,
          rhythm: "25_5",
          zoneId: null,
          startedAt: t0,
        },
      },
    ]);

    const lastSeenAt = t0 + 35 * 60_000;
    await touchOpenFocusSessions(deps, { userIds: [user.user.id], at: new Date(lastSeenAt) });
    const closed = await closeStaleFocusSessions(deps);
    expect(closed.some((session) => session.id === sid)).toBe(true);
    const [row] = await deps.db.select().from(schema.focusSessions).where(eq(schema.focusSessions.id, sid));
    expect(row?.endReason).toBe("disconnected");
    expect(row?.endedAt?.getTime()).toBe(lastSeenAt);
    expect(row?.focusedSeconds).toBe(30 * 60);
  });
});
