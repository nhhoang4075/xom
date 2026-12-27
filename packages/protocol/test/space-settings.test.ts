import { expect, test } from "bun:test";
import { canonicalTimeZone, matchTimeZone, TimeZone } from "#src/primitives.ts";
import { JoinPolicy, Space, UpdateSpaceRequest } from "#src/rest/spaces.ts";
import { UpdateUserSettingsRequest, UserSettings } from "#src/rest/users.ts";
import { TIMEZONE_ALIASES, TIMEZONES } from "#src/timezones.ts";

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
    "Asia/Ho_chi_minh",
    "Europe/kiev",
  ])
    expect(TimeZone.safeParse(timezone).success).toBe(false);
});

test("requests take a canonical name or an alias and store the canonical name", () => {
  expect(UpdateSpaceRequest.parse({ timezone: "Asia/Saigon" })).toEqual({ timezone: "Asia/Ho_Chi_Minh" });
  expect(UpdateSpaceRequest.parse({ timezone: "Europe/Kiev" })).toEqual({ timezone: "Europe/Kyiv" });
  expect(UpdateUserSettingsRequest.parse({ timeZone: "Asia/Saigon" })).toEqual({
    timeZone: "Asia/Ho_Chi_Minh",
  });
  expect(UpdateUserSettingsRequest.parse({ timeZone: "Asia/Tokyo" })).toEqual({ timeZone: "Asia/Tokyo" });
  expect(UpdateUserSettingsRequest.safeParse({ timeZone: "asia/tokyo" }).success).toBe(false);
  expect(UpdateUserSettingsRequest.safeParse({ timeZone: "abc" }).success).toBe(false);
  expect(UserSettings.shape.timeZone.safeParse("Moon/Crater").success).toBe(false);
});

test("settings patches ignore the removed microphone setting from older clients", () => {
  const legacyPatch: unknown = { focus: { unmuteOnBreak: true, checkViaPush: false } };
  expect(UpdateUserSettingsRequest.parse(legacyPatch)).toEqual({ focus: { checkViaPush: false } });
});

test("alias table covers the old names Intl lists, each pointing at a listed canonical name", () => {
  expect(TIMEZONE_ALIASES).toMatchObject({
    "Asia/Saigon": "Asia/Ho_Chi_Minh",
    "Europe/Kiev": "Europe/Kyiv",
    "Asia/Calcutta": "Asia/Kolkata",
    "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
    "Pacific/Truk": "Pacific/Chuuk",
  });
  expect(Object.keys(TIMEZONE_ALIASES)).toHaveLength(19);
  for (const [alias, name] of Object.entries(TIMEZONE_ALIASES)) {
    expect(TIMEZONES).toContain(name);
    expect(TIMEZONES).not.toContain(alias as (typeof TIMEZONES)[number]);
  }
  expect(canonicalTimeZone("Asia/Saigon")).toBe("Asia/Ho_Chi_Minh");
  expect(canonicalTimeZone("Asia/Calcutta")).toBe("Asia/Kolkata");
  expect(UpdateUserSettingsRequest.parse({ timeZone: "Asia/Calcutta" })).toEqual({
    timeZone: "Asia/Kolkata",
  });
  expect(matchTimeZone("asia/calcutta")).toBe("Asia/Kolkata");
  expect(matchTimeZone("Etc/GMT+7")).toBeNull();
  expect(canonicalTimeZone("asia/saigon")).toBeNull();
  expect(canonicalTimeZone("constructor")).toBeNull();
});

test("matchTimeZone ignores letter case and resolves aliases, for stored values only", () => {
  expect(matchTimeZone("asia/tokyo")).toBe("Asia/Tokyo");
  expect(matchTimeZone("ASIA/SAIGON")).toBe("Asia/Ho_Chi_Minh");
  expect(matchTimeZone("Utc")).toBe("UTC");
  expect(matchTimeZone("Mars/Base")).toBeNull();
  expect(matchTimeZone("toString")).toBeNull();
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
  for (const timezone of TIMEZONES) expect(TimeZone.safeParse(timezone).success).toBe(true);
});
