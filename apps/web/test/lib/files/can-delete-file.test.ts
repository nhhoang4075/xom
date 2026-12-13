import { describe, expect, test } from "bun:test";
import type { FileDto } from "@xom/protocol";
import { canDeleteFile, canRestoreFile, canSeeFileTrash } from "#src/lib/files/can-delete-file.ts";

const file = {
  uploader: {
    userId: "uploader-id",
    handle: "uploader",
    displayName: "Uploader",
    photoKey: null,
  },
} satisfies Pick<FileDto, "uploader">;

describe("canDeleteFile", () => {
  test("allows the uploader to delete their file", () => {
    expect(canDeleteFile(file, "uploader-id", "member")).toBe(true);
  });

  test("allows owners and admins to delete another person's file", () => {
    expect(canDeleteFile(file, "other-id", "owner")).toBe(true);
    expect(canDeleteFile(file, "other-id", "admin")).toBe(true);
  });

  test("denies other members, guests, and non-members", () => {
    expect(canDeleteFile(file, "other-id", "member")).toBe(false);
    expect(canDeleteFile(file, "other-id", "guest")).toBe(false);
    expect(canDeleteFile(file, "other-id", null)).toBe(false);
  });
});

describe("canRestoreFile and canSeeFileTrash", () => {
  test("allows only owners and admins", () => {
    for (const role of ["owner", "admin"] as const) {
      expect(canRestoreFile(role)).toBe(true);
      expect(canSeeFileTrash(role)).toBe(true);
    }
    for (const role of ["member", "guest", null] as const) {
      expect(canRestoreFile(role)).toBe(false);
      expect(canSeeFileTrash(role)).toBe(false);
    }
  });
});
