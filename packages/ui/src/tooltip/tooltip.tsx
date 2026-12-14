"use client";

import { Tooltip as TooltipPrimitive } from "radix-ui";
import type { ReactElement } from "react";
import "./tooltip.css";

export const TOOLTIP_DELAY_MS = 400;

export type TooltipProps = {
  content: string;
  shortcut?: string;
  side?: "top" | "right" | "bottom" | "left";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactElement;
};

export function Tooltip({ content, shortcut, side = "top", open, onOpenChange, children }: TooltipProps) {
  return (
    <TooltipPrimitive.Provider delayDuration={TOOLTIP_DELAY_MS} skipDelayDuration={0}>
      <TooltipPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <TooltipPrimitive.Trigger
          asChild
          data-xom-tooltip-trigger=""
          onFocus={(event) => {
            if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
          }}
        >
          {children}
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content className="xom-tooltip" side={side} sideOffset={8}>
            <span>{content}</span>
            {shortcut ? <kbd className="xom-tooltip-shortcut">{shortcut}</kbd> : null}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
