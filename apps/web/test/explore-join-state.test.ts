import { expect, test } from "bun:test";
import { joinStateOf } from "#src/app/spaces/_components/join-state.ts";

test("a member enters the xóm, whatever the join policy", () => {
  expect(joinStateOf({ myRole: "member", joinPolicy: "approval" })).toBe("member");
  expect(joinStateOf({ myRole: "owner", joinPolicy: "open" })).toBe("member");
});

test("a non-member joins an open xóm, and an old xóm without a policy counts as open", () => {
  expect(joinStateOf({ myRole: null, joinPolicy: "open" })).toBe("join");
  expect(joinStateOf({ myRole: null })).toBe("join");
});

test("a non-member of an approval xóm cannot join directly", () => {
  expect(joinStateOf({ myRole: null, joinPolicy: "approval" })).toBe("approval");
});
