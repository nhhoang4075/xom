"use client";

import type { LucideIcon } from "lucide-react";
import { useId } from "react";
import { Icon } from "#src/icon/icon.tsx";
import { classNames } from "#src/shared/class-names.ts";
import { Spinner } from "#src/shared/spinner.tsx";
import "#src/shared/visually-hidden.css";
import "./segmented-control.css";

export type SegmentedOption<Value extends string = string> = {
  value: Value;
  label: string;
  icon?: LucideIcon;
  disabled?: boolean;
};

export type SegmentedOptions<Value extends string = string> =
  | readonly [SegmentedOption<Value>, SegmentedOption<Value>]
  | readonly [SegmentedOption<Value>, SegmentedOption<Value>, SegmentedOption<Value>]
  | readonly [SegmentedOption<Value>, SegmentedOption<Value>, SegmentedOption<Value>, SegmentedOption<Value>];

export type SegmentedControlProps<Value extends string = string> = {
  label: string;
  options: SegmentedOptions<Value>;
  value?: Value;
  defaultValue?: Value;
  onValueChange?: (value: Value) => void;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
};

export function SegmentedControl<Value extends string = string>({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  disabled,
  loading = false,
  className,
}: SegmentedControlProps<Value>) {
  const name = useId();

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || loading || undefined}
      className={classNames("xom-segmented", className)}
      data-loading={loading || undefined}
      aria-busy={loading || undefined}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className="xom-segmented-option"
          data-icon={option.icon ? "" : undefined}
          title={option.icon ? option.label : undefined}
        >
          <input
            type="radio"
            className="xom-visually-hidden"
            name={name}
            value={option.value}
            checked={value === undefined ? undefined : value === option.value}
            defaultChecked={value === undefined ? defaultValue === option.value : undefined}
            disabled={option.disabled || disabled || loading}
            onChange={() => onValueChange?.(option.value)}
          />
          {option.icon ? (
            <Icon icon={option.icon} size={16} label={option.label} />
          ) : (
            <span>{option.label}</span>
          )}
        </label>
      ))}
      {loading ? <Spinner /> : null}
    </div>
  );
}
