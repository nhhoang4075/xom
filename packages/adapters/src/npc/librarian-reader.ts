import { gunzipSync, gzipSync } from "node:zlib";
import type { Clock } from "@xom/core/ports/clock";
import type { ObjectStore } from "@xom/core/ports/object-store";
import { cleanText, decodeText, extractDocxText } from "#src/documents/office-text.ts";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_DOCUMENT_TEXT_CHARS = 80_000;
const MAX_DOCUMENT_CACHE_BYTES = 1024 * 1024;
const MAX_PDF_PAGES = 200;
const DOCUMENT_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface LibrarianDocumentInput {
  documentId: string;
  spaceId: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  objectKey: string;
  cacheKey: string;
}

export interface LibrarianDocumentText {
  documentId: string;
  name: string;
  contentType: string;
  text: string;
}

export function isReadableLibrarianDocument(name: string, contentType: string): boolean {
  const normalized = name.toLowerCase();
  const isCsv = normalized.endsWith(".csv") && (contentType === "text/csv" || contentType === "text/plain");
  return (
    (contentType === "text/plain" && normalized.endsWith(".txt")) ||
    (contentType === "text/markdown" && normalized.endsWith(".md")) ||
    isCsv ||
    (contentType === "application/pdf" && normalized.endsWith(".pdf")) ||
    (contentType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
      normalized.endsWith(".docx"))
  );
}

interface CachedDocumentText {
  version: 1;
  createdAt: number;
  text: string;
}

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = getDocument({ data: bytes.slice() });
  const pdf = await loadingTask.promise;
  try {
    if (pdf.numPages > MAX_PDF_PAGES) throw new Error("The PDF has too many pages to read.");
    const pages: string[] = [];
    let totalChars = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .filter(Boolean)
        .join(" ");
      pages.push(text);
      totalChars += text.length;
      if (totalChars >= MAX_DOCUMENT_TEXT_CHARS) break;
    }
    return pages.join("\n");
  } finally {
    await loadingTask.destroy();
  }
}

async function cachedText(objectStore: ObjectStore, clock: Clock, cacheKey: string): Promise<string | null> {
  try {
    const meta = await objectStore.head(cacheKey);
    if (!meta) return null;
    if (meta.contentType !== "application/gzip" || meta.sizeBytes > MAX_DOCUMENT_CACHE_BYTES) return null;
    const bytes = await objectStore.readHead(cacheKey, meta.sizeBytes);
    if (!bytes || bytes.length !== meta.sizeBytes) return null;
    const cached = JSON.parse(
      gunzipSync(bytes, { maxOutputLength: MAX_DOCUMENT_CACHE_BYTES }).toString("utf8"),
    ) as CachedDocumentText;
    const age = clock.now().getTime() - cached.createdAt;
    if (
      cached.version !== 1 ||
      !Number.isFinite(cached.createdAt) ||
      age < 0 ||
      age >= DOCUMENT_CACHE_TTL_MS ||
      typeof cached.text !== "string" ||
      cached.text.length > MAX_DOCUMENT_TEXT_CHARS
    ) {
      await objectStore.delete(cacheKey);
      return null;
    }
    return cached.text;
  } catch {
    return null;
  }
}

async function writeCachedText(
  objectStore: ObjectStore,
  clock: Clock,
  cacheKey: string,
  text: string,
): Promise<void> {
  if (!objectStore.put) return;
  const cached: CachedDocumentText = { version: 1, createdAt: clock.now().getTime(), text };
  const body = gzipSync(JSON.stringify(cached));
  if (body.length > MAX_DOCUMENT_CACHE_BYTES) return;
  await objectStore.put(cacheKey, body, {
    contentType: "application/gzip",
    cacheControl: "private, max-age=604800",
  });
}

export async function readLibrarianDocument(
  objectStore: ObjectStore,
  clock: Clock,
  document: LibrarianDocumentInput,
): Promise<LibrarianDocumentText> {
  const isCsv =
    document.name.toLowerCase().endsWith(".csv") &&
    (document.contentType === "text/csv" || document.contentType === "text/plain");
  const isText =
    (document.contentType === "text/plain" && document.name.toLowerCase().endsWith(".txt")) ||
    (document.contentType === "text/markdown" && document.name.toLowerCase().endsWith(".md")) ||
    isCsv;
  const isPdf = document.contentType === "application/pdf" && document.name.toLowerCase().endsWith(".pdf");
  const isDocx =
    document.contentType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
    document.name.toLowerCase().endsWith(".docx");
  if (!isText && !isPdf && !isDocx) throw new Error("This file type does not contain readable text.");
  if (document.sizeBytes > MAX_FILE_BYTES) throw new Error("The file is too large to read.");

  const cached = await cachedText(objectStore, clock, document.cacheKey);
  if (cached !== null)
    return {
      documentId: document.documentId,
      name: document.name,
      contentType: document.contentType,
      text: cached,
    };

  const meta = await objectStore.head(document.objectKey);
  if (!meta || meta.sizeBytes !== document.sizeBytes)
    throw new Error("The file content is unavailable or incomplete.");
  const bytes = await objectStore.readHead(document.objectKey, document.sizeBytes);
  if (!bytes || bytes.length !== document.sizeBytes)
    throw new Error("The file content is unavailable or incomplete.");
  const extracted = isText
    ? decodeText(bytes)
    : isDocx
      ? extractDocxText(bytes)
      : await extractPdfText(bytes);
  const text = cleanText(extracted).slice(0, MAX_DOCUMENT_TEXT_CHARS);
  try {
    await writeCachedText(objectStore, clock, document.cacheKey, text);
  } catch {}
  return { documentId: document.documentId, name: document.name, contentType: document.contentType, text };
}
