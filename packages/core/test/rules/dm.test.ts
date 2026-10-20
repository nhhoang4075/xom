import { describe, expect, test } from "bun:test";
import { DEFAULT_DM_AUDIENCE, decideDm } from "#src/rules/dm.ts";

const f = (dmFrom: string, sharesSpace: boolean, recipientFollowsSender: boolean) => ({
  dmFrom,
  sharesSpace,
  recipientFollowsSender,
});

describe("decideDm (spec/02 privacy.dmFrom)", () => {
  test("default is shared_spaces", () => {
    expect(DEFAULT_DM_AUDIENCE).toBe("shared_spaces");
  });
  test("everyone: always ok", () => {
    expect(decideDm(f("everyone", false, false))).toBe("ok");
  });
  test("shared_spaces: needs a shared space, following is irrelevant", () => {
    expect(decideDm(f("shared_spaces", true, false))).toBe("ok");
    expect(decideDm(f("shared_spaces", false, false))).toBe("forbidden");
    expect(decideDm(f("shared_spaces", false, true))).toBe("forbidden");
  });
  test("following: recipient must follow sender, sharing a space is irrelevant", () => {
    expect(decideDm(f("following", false, true))).toBe("ok");
    expect(decideDm(f("following", false, false))).toBe("forbidden");
    expect(decideDm(f("following", true, false))).toBe("forbidden");
  });
  test("nobody: always forbidden", () => {
    expect(decideDm(f("nobody", true, true))).toBe("forbidden");
  });
  test("unknown value: forbidden", () => {
    expect(decideDm(f("whatever", true, true))).toBe("forbidden");
  });
});
