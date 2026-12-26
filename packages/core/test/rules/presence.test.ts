import { describe, expect, test } from "bun:test";
import { canSeePresence, canSeePresenceSpaceName, DEFAULT_PRESENCE_AUDIENCE } from "#src/rules/presence.ts";

const f = (visibleTo: string, isFriend: boolean, sharesSpace: boolean) => ({
  visibleTo,
  isFriend,
  sharesSpace,
});

describe("canSeePresence (spec/02 §5 visibility privacy)", () => {
  test("default is friends", () => {
    expect(DEFAULT_PRESENCE_AUDIENCE).toBe("friends");
  });
  test("everyone: always visible", () => {
    expect(canSeePresence(f("everyone", false, false))).toBe(true);
  });
  test("friends: needs a mutual follow, sharing a space is irrelevant", () => {
    expect(canSeePresence(f("friends", true, false))).toBe(true);
    expect(canSeePresence(f("friends", false, true))).toBe(false);
  });
  test("shared_spaces: needs a shared space, friendship is irrelevant", () => {
    expect(canSeePresence(f("shared_spaces", false, true))).toBe(true);
    expect(canSeePresence(f("shared_spaces", true, false))).toBe(false);
  });
  test("nobody and unknown values: never visible", () => {
    expect(canSeePresence(f("nobody", true, true))).toBe(false);
    expect(canSeePresence(f("whatever", true, true))).toBe(false);
  });
});

describe("canSeePresenceSpaceName", () => {
  test("a private space keeps its name from non-members", () => {
    expect(canSeePresenceSpaceName({ visibility: "private", viewerIsMember: false })).toBe(false);
    expect(canSeePresenceSpaceName({ visibility: "private", viewerIsMember: true })).toBe(true);
  });
  test("public and unlisted spaces show their name", () => {
    expect(canSeePresenceSpaceName({ visibility: "public", viewerIsMember: false })).toBe(true);
    expect(canSeePresenceSpaceName({ visibility: "unlisted", viewerIsMember: false })).toBe(true);
  });
});
