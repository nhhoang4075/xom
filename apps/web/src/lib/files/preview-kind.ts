import { hasTextPreview } from "@xom/core/rules/files";

export type PreviewKind = "image" | "pdf" | "text";

export function previewKind(contentType: string): PreviewKind | null {
  if (contentType.startsWith("image/")) return "image";
  if (contentType === "application/pdf") return "pdf";
  return hasTextPreview(contentType) ? "text" : null;
}
