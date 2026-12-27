import { FILE_CONTENT_TYPES } from "@xom/protocol";
import { FILES } from "./limits.ts";
import { can, type Role } from "./permissions.ts";
import { SPACE_LEVELS, type SpaceLevelDef } from "./progression.ts";

export type FileContentType = (typeof FILE_CONTENT_TYPES)[number];

export const FILE_TYPE_EXTENSIONS: Readonly<Record<FileContentType, readonly string[]>> = {
  "application/pdf": ["pdf"],
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/webp": ["webp"],
  "image/gif": ["gif"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["pptx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "text/plain": ["txt"],
  "text/markdown": ["md"],
  "application/zip": ["zip"],
};

export const FILE_MAGIC_HEAD_BYTES = 4096;

const INLINE_TYPES: ReadonlySet<FileContentType> = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

const TEXT_PREVIEW_TYPES: ReadonlySet<string> = new Set<FileContentType>([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/markdown",
  "application/zip",
]);

export function hasTextPreview(contentType: string): boolean {
  return TEXT_PREVIEW_TYPES.has(contentType);
}

const ZIP_TYPES: ReadonlySet<FileContentType> = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/zip",
]);

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const PDF = ascii("%PDF-");
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const GIF87 = ascii("GIF87a");
const GIF89 = ascii("GIF89a");
const RIFF = ascii("RIFF");
const WEBP = ascii("WEBP");
const ZIP = [0x50, 0x4b, 0x03, 0x04];

function startsWith(head: Uint8Array, sig: readonly number[], offset = 0): boolean {
  if (head.length < offset + sig.length) return false;
  return sig.every((b, i) => head[offset + i] === b);
}

function isUtf8Text(head: Uint8Array): boolean {
  if (head.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });
    return true;
  } catch {
    return false;
  }
}

export function isFileContentType(value: string): value is FileContentType {
  return (FILE_CONTENT_TYPES as readonly string[]).includes(value);
}

export function fileExtension(name: string): string | null {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return null;
  return name.slice(dot + 1).toLowerCase();
}

export function isAllowedFileType(contentType: string, name: string): contentType is FileContentType {
  if (!isFileContentType(contentType)) return false;
  const ext = fileExtension(name);
  return ext !== null && FILE_TYPE_EXTENSIONS[contentType].includes(ext);
}

export function matchesMagicBytes(contentType: FileContentType, head: Uint8Array): boolean {
  if (ZIP_TYPES.has(contentType)) return startsWith(head, ZIP);
  switch (contentType) {
    case "application/pdf":
      return startsWith(head, PDF);
    case "image/png":
      return startsWith(head, PNG);
    case "image/jpeg":
      return startsWith(head, JPEG);
    case "image/gif":
      return startsWith(head, GIF87) || startsWith(head, GIF89);
    case "image/webp":
      return startsWith(head, RIFF) && startsWith(head, WEBP, 8);
    default:
      return isUtf8Text(head);
  }
}

export function maxSpaceBytes(level: number): number {
  const def = SPACE_LEVELS.find((l) => l.level === level) ?? (SPACE_LEVELS[0] as SpaceLevelDef);
  return def.storageBytes;
}

export function fitsSpaceQuota(usedBytes: number, addBytes: number, maxBytes: number): boolean {
  return usedBytes + addBytes <= maxBytes;
}

export function isRestorable(deletedAtMs: number, nowMs: number): boolean {
  return nowMs < deletedAtMs + FILES.softDeleteRetentionMs;
}

function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function fileContentDisposition(contentType: FileContentType, name: string): string {
  const kind = INLINE_TYPES.has(contentType) ? "inline" : "attachment";
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encodeRfc5987(name)}`;
}

export function reportHidesFile(openReports: number, reporterRole: Role): boolean {
  return can(reporterRole, "file.hide") || openReports >= FILES.autoHideReports;
}
