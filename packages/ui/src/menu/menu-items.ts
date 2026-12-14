import type { LucideIcon } from "lucide-react";

export type MenuItem = {
  key: string;
  label: string;
  icon?: LucideIcon;
  shortcut?: string;
  checked?: boolean;
  group?: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
};

export type MenuGroups = {
  regular: MenuItem[];
  danger: MenuItem[];
};

export function groupMenuItems(items: readonly MenuItem[]): MenuGroups {
  return {
    regular: items.filter((item) => !item.danger),
    danger: items.filter((item) => item.danger),
  };
}
