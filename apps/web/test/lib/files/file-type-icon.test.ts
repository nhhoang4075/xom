import { describe, expect, test } from "bun:test";
import { Archive, File, FileText, Image, Presentation, Table } from "lucide-react";
import { fileTypeIcon } from "#src/lib/files/file-type-icon.ts";

describe("fileTypeIcon", () => {
  test("maps supported file content types to their icons", () => {
    expect(fileTypeIcon("application/pdf")).toBe(FileText);
    expect(fileTypeIcon("image/png")).toBe(Image);
    expect(fileTypeIcon("image/jpeg")).toBe(Image);
    expect(fileTypeIcon("image/gif")).toBe(Image);
    expect(fileTypeIcon("image/webp")).toBe(Image);
    expect(fileTypeIcon("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(
      FileText,
    );
    expect(fileTypeIcon("application/vnd.openxmlformats-officedocument.presentationml.presentation")).toBe(
      Presentation,
    );
    expect(fileTypeIcon("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).toBe(Table);
    expect(fileTypeIcon("text/plain")).toBe(FileText);
    expect(fileTypeIcon("text/markdown")).toBe(FileText);
    expect(fileTypeIcon("application/zip")).toBe(Archive);
    expect(fileTypeIcon("application/octet-stream")).toBe(File);
  });
});
