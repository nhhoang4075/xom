import { describe, expect, test } from "bun:test";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";

describe("formatFileSize", () => {
  test("formats bytes and binary megabytes with Vietnamese decimal separators", () => {
    expect(formatFileSize(0)).toBe("0 B");
    expect(formatFileSize(1)).toBe("1 B");
    expect(formatFileSize(1_250_000)).toBe("1,2 MB");
    expect(formatFileSize(320 * 1024 * 1024)).toBe("320 MB");
    expect(formatFileSize(1024 ** 3)).toBe("1 GB");
  });
});
