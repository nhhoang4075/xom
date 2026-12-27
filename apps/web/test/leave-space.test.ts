import { expect, test } from "bun:test";
import { leavesSpace } from "#src/lib/world/leave-space.ts";

const current = "http://localhost/s/abc?meetup=1";

test("only another page of this app leaves the space", () => {
  expect(leavesSpace("/settings", current, "abc")).toBe(true);
  expect(leavesSpace("/s/abc/admin", current, "abc")).toBe(true);
  expect(leavesSpace("/s/other", current, "abc")).toBe(true);
  expect(leavesSpace("/s/abc?goTo=2", current, "abc")).toBe(false);
  expect(leavesSpace("https://example.com/", current, "abc")).toBe(false);
});
