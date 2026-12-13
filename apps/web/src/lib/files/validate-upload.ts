import { FILE_CONTENT_TYPES, MAX_FILE_BYTES } from "@xom/protocol";

export const FILE_SIZE_ERROR = "Tệp lớn hơn 25 MB";
export const FILE_TYPE_ERROR = "Xóm nhận PDF, ảnh, Word, PowerPoint, Excel, văn bản, zip";

export type FileContentType = (typeof FILE_CONTENT_TYPES)[number];

const EXTENSION_CONTENT_TYPES: Record<string, FileContentType> = {
  md: "text/markdown",
  txt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  zip: "application/zip",
};

export type UploadValidationResult =
  | { valid: true; contentType: FileContentType }
  | { valid: false; error: string };

export function deriveFileContentType(name: string, browserContentType: string): FileContentType | null {
  if (browserContentType) {
    return FILE_CONTENT_TYPES.includes(browserContentType as FileContentType)
      ? (browserContentType as FileContentType)
      : null;
  }

  const extension = name.split(".").at(-1)?.toLowerCase() ?? "";
  return EXTENSION_CONTENT_TYPES[extension] ?? null;
}

export function validateUpload({
  name,
  contentType,
  sizeBytes,
}: {
  name: string;
  contentType: string;
  sizeBytes: number;
}): UploadValidationResult {
  if (sizeBytes > MAX_FILE_BYTES) return { valid: false, error: FILE_SIZE_ERROR };

  const resolvedContentType = deriveFileContentType(name, contentType);
  if (!resolvedContentType) return { valid: false, error: FILE_TYPE_ERROR };

  return { valid: true, contentType: resolvedContentType };
}

export function uploadProgressPercent(loadedBytes: number, totalBytes: number): number {
  if (totalBytes <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((loadedBytes / totalBytes) * 100)));
}

export function aggregateUploadProgress(
  uploads: readonly { sizeBytes: number; progressPercent: number }[],
): number {
  const totalBytes = uploads.reduce((total, upload) => total + Math.max(0, upload.sizeBytes), 0);
  if (totalBytes === 0) return 0;

  const loadedBytes = uploads.reduce((total, upload) => {
    const sizeBytes = Math.max(0, upload.sizeBytes);
    const progress = Math.min(100, Math.max(0, upload.progressPercent));
    return total + (sizeBytes * progress) / 100;
  }, 0);

  return uploadProgressPercent(loadedBytes, totalBytes);
}
