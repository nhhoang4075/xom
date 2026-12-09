import { describe, expect, test } from "bun:test";
import { NOTIFICATION_KINDS } from "@xom/protocol";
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
