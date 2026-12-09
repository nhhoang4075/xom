import { expect, test } from "bun:test";
import { TIMEZONES, UpdateUserSettingsRequest } from "@xom/protocol";
import { timeZoneOptions } from "#src/lib/time-zone-options.ts";

test("time zone options are exactly the names the server accepts", () => {
  const options = timeZoneOptions(new Date("2026-12-08T00:00:00.000Z"));
  expect(options.map((option) => option.value)).toEqual([...TIMEZONES]);
  for (const option of options)
    expect(UpdateUserSettingsRequest.safeParse({ timeZone: option.value }).success).toBe(true);
  for (const legacy of ["Asia/Calcutta", "Asia/Saigon", "Europe/Kiev", "Etc/GMT+7"])
    expect(options.some((option) => option.value === legacy)).toBe(false);
});

test("each option is labelled with its GMT offset", () => {
  const options = timeZoneOptions(new Date("2026-12-08T00:00:00.000Z"));
  expect(options.find((option) => option.value === "Asia/Ho_Chi_Minh")?.label).toBe(
    "(GMT+7) Asia/Ho_Chi_Minh",
  );
  expect(options.find((option) => option.value === "Asia/Kolkata")?.label).toBe("(GMT+5:30) Asia/Kolkata");
});
