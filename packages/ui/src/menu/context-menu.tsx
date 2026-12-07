"use client";

import { ContextMenu as ContextMenuPrimitive } from "radix-ui";
import type { ReactElement } from "react";
import { useFloatingLayer } from "#src/shared/dialog-layer.ts";
import { MenuEntries } from "./menu-entries.tsx";
import type { MenuItem } from "./menu-items.ts";
import "./menu.css";

export type ContextMenuProps = {
  items: readonly MenuItem[];
  onOpenChange?: (open: boolean) => void;
  children: ReactElement;
};

export function ContextMenu({ items, onOpenChange, children }: ContextMenuProps) {
  const layer = useFloatingLayer();
  return (
    <ContextMenuPrimitive.Root onOpenChange={onOpenChange}>
      <ContextMenuPrimitive.Trigger asChild>{children}</ContextMenuPrimitive.Trigger>
      <ContextMenuPrimitive.Portal>
        <ContextMenuPrimitive.Content className="xom-menu" data-layer={layer}>
          <MenuEntries
            items={items}
            Item={ContextMenuPrimitive.Item}
            Separator={ContextMenuPrimitive.Separator}
          />
        </ContextMenuPrimitive.Content>
      </ContextMenuPrimitive.Portal>
    </ContextMenuPrimitive.Root>
  );
}
