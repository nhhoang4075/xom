import { expect, test } from "bun:test";
import { JoinPolicy, Space, SpaceTimezone, UpdateSpaceRequest } from "#src/rest/spaces.ts";
import { TIMEZONES } from "#src/timezones.ts";

test("join policy is independent of visibility; PATCH does not insert defaults", () => {
  expect(JoinPolicy.parse("open")).toBe("open");
  expect(JoinPolicy.parse("approval")).toBe("approval");
  expect(JoinPolicy.safeParse("private").success).toBe(false);
  expect(UpdateSpaceRequest.parse({})).toEqual({});
  expect(UpdateSpaceRequest.parse({ joinPolicy: "approval" })).toEqual({ joinPolicy: "approval" });
});

test("space timezone accepts IANA names including DST and rejects fabricated zones or offsets", () => {
  for (const timezone of ["Asia/Ho_Chi_Minh", "America/New_York", "Europe/Berlin", "UTC"])
    expect(UpdateSpaceRequest.parse({ timezone })).toEqual({ timezone });
  for (const timezone of [
    "",
    "Moon/Crater",
    "+07:00",
    "-04:00",
    "a".repeat(65),
    "asia/ho_chi_minh",
    "Asia/Saigon",
    "Europe/Kiev",
  ])
    expect(SpaceTimezone.safeParse(timezone).success).toBe(false);
});

test("contract-first rollout accepts legacy responses without inventing the creator timezone", () => {
  const settings = Space.pick({ joinPolicy: true, timezone: true });
  expect(settings.parse({})).toEqual({});
  expect(settings.parse({ joinPolicy: "approval", timezone: "America/New_York" })).toEqual({
    joinPolicy: "approval",
    timezone: "America/New_York",
  });
  expect(settings.safeParse({ timezone: "invalid" }).success).toBe(false);
});

test("timezone list is fixed in the repo: canonical names only, no runtime dependence", () => {
  expect(TIMEZONES).toContain("Asia/Ho_Chi_Minh");
  expect(TIMEZONES).toContain("UTC");
  expect(TIMEZONES).not.toContain("Asia/Saigon");
  expect(new Set(TIMEZONES).size).toBe(TIMEZONES.length);
  for (const timezone of TIMEZONES) expect(SpaceTimezone.safeParse(timezone).success).toBe(true);
});
