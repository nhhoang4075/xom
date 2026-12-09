import { describe, expect, test } from "bun:test";
import { collabAccess } from "#src/rules/collab-access.ts";

describe("collabAccess", () => {
  test("owner, admin and member edit; a guest only views (spec/02 §1)", () => {
    expect(collabAccess("owner")).toBe("edit");
    expect(collabAccess("admin")).toBe("edit");
    expect(collabAccess("member")).toBe("edit");
    expect(collabAccess("guest")).toBe("view");
  });
});
