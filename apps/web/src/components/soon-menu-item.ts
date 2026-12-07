import type { MenuItem } from "@xom/ui";
import type { LucideIcon } from "lucide-react";
import { SOON_LABEL } from "./soon.tsx";

export function soonMenuItem(key: string, label: string, icon: LucideIcon): MenuItem {
  return { key, label, icon, disabled: true, shortcut: SOON_LABEL, onSelect: () => {} };
}
