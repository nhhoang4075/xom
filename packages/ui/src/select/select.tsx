"use client";

import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import { FieldFrame, type FieldFrameProps } from "#src/field/field-frame.tsx";
import { Icon } from "#src/icon/icon.tsx";
import { classNames } from "#src/shared/class-names.ts";
import { useFloatingLayer } from "#src/shared/dialog-layer.ts";
import { Spinner } from "#src/shared/spinner.tsx";
import "./select.css";

export type SelectOption<Value extends string = string> = {
  value: Value;
  label: string;
  disabled?: boolean;
};

export type SelectProps<Value extends string = string> = FieldFrameProps & {
  options: readonly SelectOption<Value>[];
  value?: Value;
  defaultValue?: Value;
  onValueChange?: (value: Value) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  width?: "fill" | "setting";
  name?: string;
  id?: string;
  className?: string;
};

export function Select<Value extends string = string>({
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  disabled,
  loading = false,
  width = "fill",
  name,
  className,
  ...frame
}: SelectProps<Value>) {
  const layer = useFloatingLayer();
  return (
    <FieldFrame {...frame} className={classNames("xom-select", className)}>
      {(control) => (
        <SelectPrimitive.Root
          value={value}
          defaultValue={defaultValue}
          onValueChange={(next) => onValueChange?.(next as Value)}
          disabled={disabled || loading}
          name={name}
        >
          <SelectPrimitive.Trigger
            {...control}
            className="xom-select-trigger"
            data-width={width}
            data-loading={loading || undefined}
            aria-busy={loading || undefined}
          >
            <span className="xom-select-value">
              <SelectPrimitive.Value placeholder={placeholder} />
            </span>
            {loading ? <Spinner /> : <Icon icon={ChevronDown} size={16} />}
          </SelectPrimitive.Trigger>
          <SelectPrimitive.Portal>
            <SelectPrimitive.Content
              className="xom-select-content"
              position="popper"
              sideOffset={8}
              data-layer={layer}
            >
              <SelectPrimitive.ScrollUpButton className="xom-select-scroll">
                <Icon icon={ChevronUp} size={16} />
              </SelectPrimitive.ScrollUpButton>
              <SelectPrimitive.Viewport className="xom-select-viewport">
                {options.map((option) => (
                  <SelectPrimitive.Item
                    key={option.value}
                    value={option.value}
                    disabled={option.disabled}
                    className="xom-select-item"
                  >
                    <span className="xom-select-item-label">
                      <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                    </span>
                    <SelectPrimitive.ItemIndicator>
                      <Icon icon={Check} size={16} />
                    </SelectPrimitive.ItemIndicator>
                  </SelectPrimitive.Item>
                ))}
              </SelectPrimitive.Viewport>
              <SelectPrimitive.ScrollDownButton className="xom-select-scroll">
                <Icon icon={ChevronDown} size={16} />
              </SelectPrimitive.ScrollDownButton>
            </SelectPrimitive.Content>
          </SelectPrimitive.Portal>
        </SelectPrimitive.Root>
      )}
    </FieldFrame>
  );
}
