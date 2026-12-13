import { Archive, File, FileText, Image, type LucideIcon, Presentation, Table } from "lucide-react";

export function fileTypeIcon(contentType: string): LucideIcon {
  if (contentType.startsWith("image/")) return Image;
  if (contentType === "application/zip") return Archive;
  if (contentType === "application/vnd.openxmlformats-officedocument.presentationml.presentation")
    return Presentation;
  if (contentType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") return Table;
  if (
    contentType === "application/pdf" ||
    contentType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    contentType === "text/plain" ||
    contentType === "text/markdown"
  )
    return FileText;
  return File;
}
