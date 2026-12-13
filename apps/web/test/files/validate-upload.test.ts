import { describe, expect, test } from "bun:test";
import { FILE_CONTENT_TYPES, MAX_FILE_BYTES } from "@xom/protocol";
import {
  aggregateUploadProgress,
  deriveFileContentType,
  FILE_SIZE_ERROR,
  FILE_TYPE_ERROR,
  uploadProgressPercent,
  validateUpload,
} from "#src/lib/files/validate-upload.ts";

describe("file upload validation", () => {
  test("accepts the 25 MB limit and rejects files above it", () => {
    expect(MAX_FILE_BYTES).toBe(25 * 1024 * 1024);
    expect(
      validateUpload({ name: "report.pdf", contentType: "application/pdf", sizeBytes: MAX_FILE_BYTES }),
    ).toEqual({ valid: true, contentType: "application/pdf" });
    expect(
      validateUpload({ name: "report.pdf", contentType: "application/pdf", sizeBytes: MAX_FILE_BYTES + 1 }),
    ).toEqual({ valid: false, error: FILE_SIZE_ERROR });
  });

  test("accepts the MIME types in the protocol contract", () => {
    for (const contentType of FILE_CONTENT_TYPES) {
      expect(deriveFileContentType("file.bin", contentType)).toBe(contentType);
    }
  });

  test("uses only the specified extensions when the browser MIME type is empty", () => {
    expect(deriveFileContentType("notes.md", "")).toBe("text/markdown");
    expect(deriveFileContentType("notes.TXT", "")).toBe("text/plain");
    expect(deriveFileContentType("report.docx", "")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(deriveFileContentType("slides.pptx", "")).toBe(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
    expect(deriveFileContentType("budget.xlsx", "")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(deriveFileContentType("archive.zip", "")).toBe("application/zip");
    expect(deriveFileContentType("report.pdf", "")).toBeNull();
  });

  test("does not replace a nonempty unsupported browser MIME type with the extension", () => {
    expect(deriveFileContentType("report.pdf", "application/octet-stream")).toBeNull();
    expect(
      validateUpload({ name: "report.pdf", contentType: "application/octet-stream", sizeBytes: 1 }),
    ).toEqual({ valid: false, error: FILE_TYPE_ERROR });
  });
});

describe("upload progress", () => {
  test("clamps determinate progress to the file bounds", () => {
    expect(uploadProgressPercent(0, MAX_FILE_BYTES)).toBe(0);
    expect(uploadProgressPercent(MAX_FILE_BYTES / 2, MAX_FILE_BYTES)).toBe(50);
    expect(uploadProgressPercent(MAX_FILE_BYTES, MAX_FILE_BYTES)).toBe(100);
    expect(uploadProgressPercent(MAX_FILE_BYTES + 1, MAX_FILE_BYTES)).toBe(100);
    expect(uploadProgressPercent(1, 0)).toBe(0);
  });

  test("weights the batch progress by each file size", () => {
    expect(
      aggregateUploadProgress([
        { sizeBytes: 5 * 1024 * 1024, progressPercent: 100 },
        { sizeBytes: 25 * 1024 * 1024, progressPercent: 0 },
      ]),
    ).toBe(17);
    expect(aggregateUploadProgress([])).toBe(0);
  });
});
