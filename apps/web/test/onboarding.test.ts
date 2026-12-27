import { describe, expect, test } from "bun:test";
import { handleStatus, onboardingNext, onboardingPath } from "#src/lib/onboarding.ts";

describe("onboarding return path", () => {
  test("carries the device check of the invite and reads it back", () => {
    const path = onboardingPath("/s/space-1/prejoin");
    expect(path).toBe("/onboarding?next=%2Fs%2Fspace-1%2Fprejoin");
    expect(onboardingNext(path.slice(path.indexOf("?")))).toBe("/s/space-1/prejoin");
  });

  test("ignores a missing or an outside address", () => {
    expect(onboardingNext("")).toBeNull();
    expect(onboardingNext("?next=https%3A%2F%2Fevil.com")).toBeNull();
    expect(onboardingNext("?next=%2F%2Fevil.com")).toBeNull();
  });
});

describe("handleStatus", () => {
  const base = { handle: "an", current: "minh", checked: "an", owner: "none" } as const;

  test("follows the format [a-z0-9_]{3,30} of F-SOC-01", () => {
    for (const handle of ["an", "a".repeat(31), "An_1", "a-b-c", ""])
      expect(handleStatus({ ...base, handle, checked: handle })).toBe("invalid");
    for (const handle of ["an_", "a".repeat(30), "123"])
      expect(handleStatus({ ...base, handle, checked: handle })).toBe("free");
  });

  test("reports an owner only for the handle that was checked", () => {
    const typed = { ...base, handle: "lan_1" };
    expect(handleStatus({ ...typed, checked: "lan" })).toBe("checking");
    expect(handleStatus({ ...typed, checked: "lan_1", owner: undefined })).toBe("checking");
    expect(handleStatus({ ...typed, checked: "lan_1", owner: "someone" })).toBe("taken");
    expect(handleStatus({ ...typed, checked: "lan_1", owner: "unknown" })).toBe("unknown");
    expect(handleStatus({ ...typed, handle: "minh", owner: "someone" })).toBe("unchanged");
  });
});
