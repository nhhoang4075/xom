"use client";

import { Tabs as TabsPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "./tabs.css";

export type TabItem<Value extends string = string> = {
  value: Value;
  label: string;
  content: ReactNode;
  disabled?: boolean;
};

export type TabsProps<Value extends string = string> = {
  label: string;
  items: readonly TabItem<Value>[];
  variant?: "underline" | "pill";
  value?: Value;
  defaultValue?: Value;
  onValueChange?: (value: Value) => void;
  className?: string;
};

export function Tabs<Value extends string = string>({
  label,
  items,
  variant = "underline",
  value,
  defaultValue,
  onValueChange,
  className,
}: TabsProps<Value>) {
  return (
    <TabsPrimitive.Root
      className={classNames("xom-tabs", className)}
      data-variant={variant}
      value={value}
      defaultValue={defaultValue ?? items[0]?.value}
      onValueChange={(next) => onValueChange?.(next as Value)}
    >
      <TabsPrimitive.List className="xom-tabs-list" aria-label={label}>
        {items.map((item) => (
          <TabsPrimitive.Trigger
            key={item.value}
            value={item.value}
            disabled={item.disabled}
            className="xom-tabs-trigger"
          >
            {item.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {items.map((item) => (
        <TabsPrimitive.Content key={item.value} value={item.value} className="xom-tabs-panel">
          {item.content}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  );
}
