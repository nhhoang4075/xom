import type { FileDto, Space } from "@xom/protocol";

export function canDeleteFile(
  file: Pick<FileDto, "uploader">,
  selfUserId: string,
  role: Space["myRole"],
): boolean {
  return file.uploader.userId === selfUserId || canRestoreFile(role);
}

export function canRestoreFile(role: Space["myRole"]): boolean {
  return role === "owner" || role === "admin";
}

export function canSeeFileTrash(role: Space["myRole"]): boolean {
  return canRestoreFile(role);
}
