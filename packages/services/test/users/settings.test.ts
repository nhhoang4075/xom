import { describe, expect, test } from "bun:test";
import { NOTIFICATION_KINDS } from "@xom/protocol";
import { DEFAULT_USER_SETTINGS } from "#src/users/settings.ts";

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
