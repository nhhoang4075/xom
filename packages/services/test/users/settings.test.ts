import { describe, expect, test } from "bun:test";
import { NOTIFICATION_KINDS } from "@xom/protocol";
import { effectiveRewardTimeZone, scheduleRewardTimeZone } from "#src/users/reward-time-zone.ts";
import {
  DEFAULT_USER_SETTINGS,
  isValidTimeZone,
  mergeUserSettingsWithDefaults,
} from "#src/users/settings.ts";

describe("DEFAULT_USER_SETTINGS", () => {
  test("covers every notification kind according to spec 02 §6.4 matrix", () => {
    for (const kind of NOTIFICATION_KINDS) {
      const config = DEFAULT_USER_SETTINGS.notifications[kind];
      expect(config).toBeDefined();

      if (kind === "space_invited") {
        expect(config).toEqual({ in_app: true, push: true, email: true });
      } else if (kind === "weekly_digest") {
        expect(config).toEqual({ in_app: false, push: false, email: true });
      } else if (
        [
          "meetup_invited",
          "meetup_starting",
          "streak_at_risk",
          "focus_check",
          "chat_dm",
          "knock",
          "mention",
        ].includes(kind)
      ) {
        expect(config).toEqual({ in_app: true, push: true, email: false });
      } else {
        expect(config).toEqual({ in_app: true, push: false, email: false });
      }
    }
  });
});

describe("presenceVisibleTo on read", () => {
  const read = (privacy: Record<string, unknown>) =>
    mergeUserSettingsWithDefaults({ privacy }, 1, new Date("2026-12-23T00:00:00.000Z")).privacy
      .presenceVisibleTo;

  test("defaults to friends and keeps a stored shared_spaces", () => {
    expect(read({})).toBe("friends");
    expect(read({ presenceVisibleTo: "shared_spaces" })).toBe("shared_spaces");
  });
});

describe("stored timeZone on read", () => {
  const read = (timeZone: unknown) =>
    mergeUserSettingsWithDefaults({ timeZone }, 1, new Date("2026-12-08T00:00:00.000Z")).timeZone;

  test("matches case-insensitively and turns aliases into canonical names", () => {
    expect(read("Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(read("asia/tokyo")).toBe("Asia/Tokyo");
    expect(read("ASIA/HO_CHI_MINH")).toBe("Asia/Ho_Chi_Minh");
    expect(read("Asia/Saigon")).toBe("Asia/Ho_Chi_Minh");
    expect(read("europe/kiev")).toBe("Europe/Kyiv");
    expect(read("Asia/Calcutta")).toBe("Asia/Kolkata");
    expect(read("utc")).toBe("UTC");
  });

  test("falls back to Asia/Ho_Chi_Minh when nothing matches", () => {
    expect(read("Mars/Base")).toBe("Asia/Ho_Chi_Minh");
    expect(read("+07:00")).toBe("Asia/Ho_Chi_Minh");
    expect(read("")).toBe("Asia/Ho_Chi_Minh");
    expect(read(42)).toBe("Asia/Ho_Chi_Minh");
    expect(read(undefined)).toBe("Asia/Ho_Chi_Minh");
  });

  test("the write check only accepts canonical names", () => {
    expect(isValidTimeZone("Asia/Tokyo")).toBe(true);
    expect(isValidTimeZone("asia/tokyo")).toBe(false);
    expect(isValidTimeZone("Asia/Saigon")).toBe(false);
  });
});

describe("reward time zone", () => {
  test("a change takes effect at the old local midnight and respects the daily change limit", () => {
    const oldZone = "Asia/Ho_Chi_Minh";
    const newZone = "America/Los_Angeles";
    const requestedAt = Date.parse("2026-12-11T12:00:00Z");
    const effectiveAt = Date.parse("2026-12-11T17:00:00Z");
    const scheduled = scheduleRewardTimeZone({}, oldZone, newZone, requestedAt);

    expect(effectiveRewardTimeZone(scheduled, newZone, effectiveAt - 1)).toBe(oldZone);
    expect(effectiveRewardTimeZone(scheduled, newZone, effectiveAt)).toBe(newZone);
    expect(scheduleRewardTimeZone(scheduled, newZone, newZone, requestedAt + 1)).toEqual({});
    expect(() => scheduleRewardTimeZone(scheduled, newZone, "Asia/Tokyo", requestedAt + 1)).toThrow(
      "User time zone can change only once per day",
    );
  });
});

describe("stored focus.autoJoinZoneRhythm on read", () => {
  const read = (focus?: Record<string, unknown>) =>
    mergeUserSettingsWithDefaults(focus ? { focus } : {}, 1, new Date("2026-12-08T00:00:00.000Z")).focus
      .autoJoinZoneRhythm;

  test("rows saved without the key read as ask", () => {
    expect(read()).toBe("ask");
    expect(read({ defaultRhythm: "25_5" })).toBe("ask");
    expect(read({ autoJoinZoneRhythm: "always" })).toBe("always");
  });

  test("ignores the removed microphone setting in stored settings", () => {
    const settings = mergeUserSettingsWithDefaults(
      { focus: { unmuteOnBreak: true, autoJoinZoneRhythm: "always" } },
      1,
      new Date("2026-12-08T00:00:00.000Z"),
    );

    expect(settings.focus).toEqual({
      defaultRhythm: "free",
      checkViaPush: true,
      autoJoinZoneRhythm: "always",
    });
  });
});
