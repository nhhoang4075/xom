"use client";

import { Switch as SwitchPrimitive } from "radix-ui";
import { useId } from "react";
import { classNames } from "#src/shared/class-names.ts";
import { Spinner } from "#src/shared/spinner.tsx";
import "#src/shared/visually-hidden.css";
import "./switch.css";

export type SwitchProps = {
  label: string;
  hint?: string;
  hideLabel?: boolean;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  loading?: boolean;
  id?: string;
  className?: string;
};

export function Switch({
  label,
  hint,
  hideLabel = false,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled,
  loading = false,
  id,
  className,
}: SwitchProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = `${controlId}-hint`;

  return (
    <div className={classNames("xom-switch", className)}>
      <div className={classNames("xom-switch-text", hideLabel && "xom-visually-hidden")}>
        <label htmlFor={controlId}>{label}</label>
        {hint ? (
          <p id={hintId} className="xom-switch-hint">
            {hint}
          </p>
        ) : null}
      </div>
      {loading ? <Spinner /> : null}
      <SwitchPrimitive.Root
        id={controlId}
        className="xom-switch-track"
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={onCheckedChange}
        disabled={disabled || loading}
        data-loading={loading || undefined}
        aria-busy={loading || undefined}
        aria-describedby={hint ? hintId : undefined}
      >
        <SwitchPrimitive.Thumb className="xom-switch-thumb" />
      </SwitchPrimitive.Root>
    </div>
  );
}
