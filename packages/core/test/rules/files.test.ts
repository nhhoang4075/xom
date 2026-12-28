import { describe, expect, test } from "bun:test";
import {
  FILE_MAGIC_HEAD_BYTES,
  fileContentDisposition,
  fileExtension,
  fitsSpaceQuota,
  isAllowedFileType,
  isRestorable,
  matchesMagicBytes,
  maxSpaceBytes,
  reportHidesFile,
} from "#src/rules/files.ts";

const GB = 1024 ** 3;
const DAY = 24 * 60 * 60 * 1000;
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const bytes = (...xs: (number | string)[]) =>
  new Uint8Array(xs.flatMap((x) => (typeof x === "string" ? Array.from(x, (c) => c.charCodeAt(0)) : [x])));

describe("file types", () => {
  test("the extension is the lowercased part after the last dot", () => {
    expect(fileExtension("Báo cáo.final.PDF")).toBe("pdf");
    expect(fileExtension("README")).toBeNull();
    expect(fileExtension(".env")).toBeNull();
    expect(fileExtension("a.")).toBeNull();
  });

  test("only the spec types are allowed, and the extension must match the content type", () => {
    expect(isAllowedFileType("application/pdf", "a.pdf")).toBe(true);
    expect(isAllowedFileType("image/jpeg", "a.JPEG")).toBe(true);
    expect(isAllowedFileType("image/jpeg", "a.jpg")).toBe(true);
    expect(isAllowedFileType(DOCX, "a.docx")).toBe(true);
    expect(isAllowedFileType("text/markdown", "notes.md")).toBe(true);
    expect(isAllowedFileType("application/pdf", "a.png")).toBe(false);
    expect(isAllowedFileType("application/pdf", "a")).toBe(false);
    expect(isAllowedFileType("application/x-msdownload", "a.exe")).toBe(false);
    expect(isAllowedFileType("image/svg+xml", "a.svg")).toBe(false);
  });
});

describe("magic bytes", () => {
  test("binary types need their standard signature", () => {
    expect(matchesMagicBytes("application/pdf", bytes("%PDF-1.7"))).toBe(true);
    expect(matchesMagicBytes("image/png", bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a))).toBe(true);
    expect(matchesMagicBytes("image/jpeg", bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(matchesMagicBytes("image/gif", bytes("GIF87a"))).toBe(true);
    expect(matchesMagicBytes("image/gif", bytes("GIF89a"))).toBe(true);
    expect(matchesMagicBytes("image/webp", bytes("RIFF", 0, 0, 0, 0, "WEBP"))).toBe(true);
    expect(matchesMagicBytes("application/pdf", bytes(0xff, 0xd8, 0xff))).toBe(false);
    expect(matchesMagicBytes("image/webp", bytes("RIFF", 0, 0, 0, 0, "WAVE"))).toBe(false);
    expect(matchesMagicBytes("image/png", new Uint8Array())).toBe(false);
  });

  test("docx, pptx, xlsx and zip all accept the ZIP signature", () => {
    const zip = bytes("PK", 3, 4, 20, 0);
    expect(matchesMagicBytes(DOCX, zip)).toBe(true);
    expect(matchesMagicBytes("application/zip", zip)).toBe(true);
    expect(matchesMagicBytes(DOCX, bytes("%PDF-"))).toBe(false);
  });

  test("txt and md must be valid UTF-8 without a NUL byte in the first 4 KB", () => {
    expect(FILE_MAGIC_HEAD_BYTES).toBe(4096);
    expect(matchesMagicBytes("text/plain", new TextEncoder().encode("Xin chào xóm"))).toBe(true);
    expect(matchesMagicBytes("text/markdown", new Uint8Array())).toBe(true);
    expect(matchesMagicBytes("text/plain", bytes("ab", 0, "cd"))).toBe(false);
    expect(matchesMagicBytes("text/plain", bytes(0xc3, 0x28))).toBe(false);
    const cut = new TextEncoder().encode(`${"a".repeat(4095)}ó`).subarray(0, 4096);
    expect(matchesMagicBytes("text/plain", cut)).toBe(true);
  });
});

describe("quota and retention", () => {
  test("a xóm keeps 1 GB, and 3 GB from level 3", () => {
    expect(maxSpaceBytes(1)).toBe(GB);
    expect(maxSpaceBytes(2)).toBe(GB);
    expect(maxSpaceBytes(3)).toBe(3 * GB);
    expect(maxSpaceBytes(4)).toBe(3 * GB);
  });

  test("a file fits when the total stays within the quota", () => {
    expect(fitsSpaceQuota(GB - 10, 10, GB)).toBe(true);
    expect(fitsSpaceQuota(GB - 10, 11, GB)).toBe(false);
  });

  test("a deleted file can be restored for 30 days", () => {
    expect(isRestorable(0, 30 * DAY - 1)).toBe(true);
    expect(isRestorable(0, 30 * DAY)).toBe(false);
  });
});

describe("content disposition", () => {
  test("PDF and images open inline, other types download", () => {
    expect(fileContentDisposition("application/pdf", "a.pdf")).toStartWith("inline;");
    expect(fileContentDisposition("image/png", "a.png")).toStartWith("inline;");
    expect(fileContentDisposition(DOCX, "a.docx")).toStartWith("attachment;");
    expect(fileContentDisposition("text/plain", "a.txt")).toStartWith("attachment;");
  });

  test("the name keeps Vietnamese through RFC 6266 filename*", () => {
    expect(fileContentDisposition("application/zip", 'Bài "1".zip')).toBe(
      `attachment; filename="B_i _1_.zip"; filename*=UTF-8''B%C3%A0i%20%221%22.zip`,
    );
  });
});

describe("reported files", () => {
  test("three open reports, or one from owner or admin, hide a file", () => {
    expect(reportHidesFile(2, "member")).toBe(false);
    expect(reportHidesFile(3, "guest")).toBe(true);
    expect(reportHidesFile(1, "member")).toBe(false);
    expect(reportHidesFile(1, "admin")).toBe(true);
    expect(reportHidesFile(1, "owner")).toBe(true);
  });
});
