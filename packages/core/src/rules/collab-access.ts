import type { Role } from "./zone.ts";

export type CollabAccess = "edit" | "view";

export function collabAccess(role: Role): CollabAccess {
  return role === "guest" ? "view" : "edit";
}
