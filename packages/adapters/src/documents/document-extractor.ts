import type { DocumentExtractor } from "@xom/core/ports/document-extractor";
import { cleanText, decodeText, extractDocxText, extractPptxText, extractXlsxText } from "./office-text.ts";
import { listZipEntries } from "./zip-entries.ts";

const MAX_PREVIEW_CHARS = 80_000;
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function rawText(contentType: string, bytes: Uint8Array): string {
  switch (contentType) {
    case "text/plain":
    case "text/markdown":
      return decodeText(bytes);
    case DOCX:
      return extractDocxText(bytes);
    case PPTX:
      return extractPptxText(bytes, MAX_PREVIEW_CHARS);
    case XLSX:
      return extractXlsxText(bytes, MAX_PREVIEW_CHARS);
    case "application/zip":
      return listZipEntries(bytes)
        .map((entry) => entry.name)
        .filter((name) => !name.endsWith("/"))
        .join("\n");
    default:
      throw new Error("This file type does not contain readable text.");
  }
}

export function createDocumentExtractor(): DocumentExtractor {
  return {
    async extract(contentType, bytes) {
      const text = cleanText(rawText(contentType, bytes));
      return { text: text.slice(0, MAX_PREVIEW_CHARS), truncated: text.length > MAX_PREVIEW_CHARS };
    },
  };
}
