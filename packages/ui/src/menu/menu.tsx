"use client";

import { DropdownMenu } from "radix-ui";
import type { ReactElement } from "react";
import { useFloatingLayer } from "#src/shared/dialog-layer.ts";
import { MenuEntries } from "./menu-entries.tsx";
import type { MenuItem } from "./menu-items.ts";
import "./menu.css";

export type MenuProps = {
  trigger: ReactElement;
  items: readonly MenuItem[];
  align?: "start" | "center" | "end";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string | undefined;
};

export function Menu({ trigger, items, align = "start", open, onOpenChange, className }: MenuProps) {
  const layer = useFloatingLayer();
  return (
    <DropdownMenu.Root open={open} onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={className ? `xom-menu ${className}` : "xom-menu"}
          align={align}
          sideOffset={8}
          data-layer={layer}
        >
          <MenuEntries items={items} Item={DropdownMenu.Item} Separator={DropdownMenu.Separator} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
