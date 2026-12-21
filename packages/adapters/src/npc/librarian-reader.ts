import { gunzipSync, gzipSync, inflateRawSync } from "node:zlib";
import type { Clock } from "@xom/core/ports/clock";
import type { ObjectStore } from "@xom/core/ports/object-store";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_DOCUMENT_TEXT_CHARS = 80_000;
const MAX_DOCUMENT_CACHE_BYTES = 1024 * 1024;
const MAX_DOCX_XML_BYTES = 5 * 1024 * 1024;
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

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes).replace(/^\uFEFF/, "");
}

function cleanText(text: string): string {
  const normalized = text.normalize("NFC");
  const cleaned = Array.from(normalized).filter((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code === 9 || code === 10 || code === 13 || !(code <= 31 || (code >= 127 && code <= 159));
  });
  return cleaned.join("").trim().slice(0, MAX_DOCUMENT_TEXT_CHARS);
}

function decodeXmlText(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_entity, code: string) => {
    if (code === "amp") return "&";
    if (code === "lt") return "<";
    if (code === "gt") return ">";
    if (code === "quot") return '"';
    if (code === "apos") return "'";
    const point = code.startsWith("#x")
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10);
    return Number.isFinite(point) && point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
  });
}

function readDocxDocumentXml(bytes: Uint8Array): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minimumEndRecord = 22;
  const maximumCommentBytes = 65_535;
  const start = Math.max(0, bytes.length - minimumEndRecord - maximumCommentBytes);
  let endRecord = -1;
  for (let offset = bytes.length - minimumEndRecord; offset >= start; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      endRecord = offset;
      break;
    }
  }
  if (endRecord < 0) throw new Error("The file is not a supported DOCX file.");
  if (view.getUint16(endRecord + 4, true) !== 0 || view.getUint16(endRecord + 6, true) !== 0)
    throw new Error("The DOCX archive uses multiple disks.");
  const entries = view.getUint16(endRecord + 10, true);
  const directorySize = view.getUint32(endRecord + 12, true);
  const directoryOffset = view.getUint32(endRecord + 16, true);
  if (
    view.getUint16(endRecord + 8, true) !== entries ||
    entries > 10_000 ||
    directoryOffset + directorySize > endRecord
  )
    throw new Error("The DOCX archive directory is invalid.");

  let offset = directoryOffset;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for (let index = 0; index < entries; index += 1) {
    if (offset + 46 > directoryOffset + directorySize || view.getUint32(offset, true) !== 0x02014b50)
      throw new Error("The DOCX archive directory is invalid.");
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const entryEnd = offset + 46 + nameLength + extraLength + commentLength;
    if (entryEnd > directoryOffset + directorySize) throw new Error("The DOCX archive directory is invalid.");
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (name === "word/document.xml") {
      if (
        (flags & 1) !== 0 ||
        uncompressedSize > MAX_DOCX_XML_BYTES ||
        compressedSize > bytes.length ||
        (method !== 0 && method !== 8) ||
        localOffset + 30 > bytes.length ||
        view.getUint32(localOffset, true) !== 0x04034b50
      )
        throw new Error("The DOCX document entry is not supported.");
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const bodyOffset = localOffset + 30 + localNameLength + localExtraLength;
      const bodyEnd = bodyOffset + compressedSize;
      if (bodyOffset > bytes.length || bodyEnd > bytes.length)
        throw new Error("The DOCX document entry is invalid.");
      const compressed = bytes.subarray(bodyOffset, bodyEnd);
      const xml =
        method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: MAX_DOCX_XML_BYTES });
      if (xml.length !== uncompressedSize) throw new Error("The DOCX document entry is incomplete.");
      return xml;
    }
    offset = entryEnd;
  }
  throw new Error("The DOCX file has no readable document text.");
}

function extractDocxText(bytes: Uint8Array): string {
  const xml = decodeText(readDocxDocumentXml(bytes));
  return xml
    .split(/<\/w:p\s*>/)
    .map((paragraph) =>
      [...paragraph.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t\s*>/g)]
        .map((match) => decodeXmlText(match[1] ?? ""))
        .join(""),
    )
    .filter(Boolean)
    .join("\n");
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
  const text = cleanText(extracted);
  try {
    await writeCachedText(objectStore, clock, document.cacheKey, text);
  } catch {}
  return { documentId: document.documentId, name: document.name, contentType: document.contentType, text };
}
