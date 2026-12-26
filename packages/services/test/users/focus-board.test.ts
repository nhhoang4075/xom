import { describe, expect, test } from "bun:test";
import { schema } from "@xom/db";
import { getMyFocusStats, listMyFocusSessions, updateUserSettings } from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, codeOf } = useServices("users_focus_board");

async function person(name: string) {
  const userId = await makeUser(deps.db, name);
  const spaceId = await makeSpace(deps.db, userId);
  const add = async (from: string, to: string | null, rhythm: "free" | "25_5" = "free") => {
    const id = Bun.randomUUIDv7();
    const startedAt = new Date(from);
    const endedAt = to ? new Date(to) : null;
    await deps.db.insert(schema.focusSessions).values({
      id,
      userId,
      spaceId,
      rhythm,
      startedAt,
      lastConfirmedAt: startedAt,
      endedAt,
      endReason: endedAt ? "stopped" : null,
      focusedSeconds: endedAt ? (endedAt.getTime() - startedAt.getTime()) / 1000 : null,
    });
    return id;
  };
  return { userId, add };
}

describe("getMyFocusStats", () => {
  test("a person with no session has seven days of zero", async () => {
    clock.set(new Date("2026-12-23T05:00:00Z"));
    const { userId } = await person("empty");
    const stats = await getMyFocusStats(deps, userId, { days: 7 });
    expect(stats).toMatchObject({ todayMinutes: 0, weekMinutes: 0 });
    expect(stats.daily.map(({ date }) => date)).toEqual([
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
    ]);
    expect(stats.daily.every(({ minutes }) => minutes === 0)).toBe(true);
  });

  test("splits a session across midnight by the user's days and counts only their own sessions", async () => {
    clock.set(new Date("2026-12-23T05:00:00Z"));
    const me = await person("midnight");
    const other = await person("other");
    await me.add("2026-12-22T16:30:00Z", "2026-12-22T17:20:00Z");
    await other.add("2026-12-23T01:00:00Z", "2026-12-23T03:00:00Z");
    expect(await getMyFocusStats(deps, me.userId, { days: 2 })).toEqual({
      todayMinutes: 20,
      weekMinutes: 50,
      daily: [
        { date: "2026-12-22", minutes: 30 },
        { date: "2026-12-23", minutes: 20 },
      ],
    });
  });

  test("the week starts on Monday, breaks are not counted and an open session is left out", async () => {
    clock.set(new Date("2026-12-23T05:00:00Z"));
    const me = await person("week");
    await me.add("2026-12-20T16:50:00Z", "2026-12-20T17:10:00Z");
    await me.add("2026-12-22T02:00:00Z", "2026-12-22T03:00:00Z", "25_5");
    await me.add("2026-12-23T04:00:00Z", null);
    expect(await getMyFocusStats(deps, me.userId, { days: 1 })).toEqual({
      todayMinutes: 0,
      weekMinutes: 60,
      daily: [{ date: "2026-12-23", minutes: 0 }],
    });
  });

  test("a new time zone changes the days only from the next midnight", async () => {
    clock.set(new Date("2026-12-22T05:00:00Z"));
    const me = await person("zone");
    await me.add("2026-12-21T18:00:00Z", "2026-12-21T18:30:00Z");
    await updateUserSettings(deps, me.userId, { revision: 0, timeZone: "UTC" });
    expect((await getMyFocusStats(deps, me.userId, { days: 1 })).daily).toEqual([
      { date: "2026-12-22", minutes: 30 },
    ]);
    await me.add("2026-12-23T18:00:00Z", "2026-12-23T18:40:00Z");
    clock.set(new Date("2026-12-23T20:00:00Z"));
    expect((await getMyFocusStats(deps, me.userId, { days: 2 })).daily).toEqual([
      { date: "2026-12-22", minutes: 30 },
      { date: "2026-12-23", minutes: 40 },
    ]);
  });
});

describe("listMyFocusSessions", () => {
  test("pages the caller's sessions newest first, with an open session at 0 minutes", async () => {
    const me = await person("history");
    const other = await person("stranger");
    await other.add("2026-12-22T00:00:00Z", "2026-12-22T01:00:00Z");
    const first = await me.add("2026-12-20T00:00:00Z", "2026-12-20T00:45:30Z");
    const second = await me.add("2026-12-21T00:00:00Z", "2026-12-21T01:00:00Z", "25_5");
    const open = await me.add("2026-12-22T00:00:00Z", null);

    const page = await listMyFocusSessions(deps, me.userId, { limit: 2 });
    expect(page.items.map((item) => item.focusSessionId)).toEqual([open, second]);
    expect(page.items[0]).toMatchObject({ endedAt: null, endReason: null, focusedMinutes: 0, label: null });
    if (!page.nextCursor) throw new Error("a second page was expected");
    const rest = await listMyFocusSessions(deps, me.userId, { limit: 2, cursor: page.nextCursor });
    expect(rest.items).toMatchObject([
      {
        focusSessionId: first,
        focusedMinutes: 45,
        endReason: "stopped",
        endedAt: "2026-12-20T00:45:30.000Z",
      },
    ]);
    expect(rest.nextCursor).toBeNull();
    expect(await codeOf(listMyFocusSessions(deps, me.userId, { limit: 2, cursor: "bad" }))).toBe(
      "validation_failed",
    );
  });
});
