"use client";

import { useId } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "./radio-group.css";

export type RadioOption<Value extends string = string> = {
  value: Value;
  label: string;
  disabled?: boolean;
};

export type RadioGroupProps<Value extends string = string> = {
  label: string;
  options: readonly RadioOption<Value>[];
  value?: Value;
  defaultValue?: Value;
  onValueChange?: (value: Value) => void;
  name?: string;
  disabled?: boolean;
  error?: string;
  className?: string;
};

export function RadioGroup<Value extends string = string>({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  name,
  disabled,
  error,
  className,
}: RadioGroupProps<Value>) {
  const generatedName = useId();
  const errorId = `${generatedName}-error`;

  return (
    <fieldset
      className={classNames("xom-radio-group", className)}
      disabled={disabled}
      data-invalid={error ? "" : undefined}
      aria-describedby={error ? errorId : undefined}
    >
      <legend className="xom-radio-legend">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className="xom-radio-row">
          <input
            type="radio"
            className="xom-radio-input"
            name={name ?? generatedName}
            value={option.value}
            checked={value === undefined ? undefined : value === option.value}
            defaultChecked={value === undefined ? defaultValue === option.value : undefined}
            disabled={option.disabled}
            onChange={() => onValueChange?.(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
      {error ? (
        <p id={errorId} className="xom-radio-error">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
