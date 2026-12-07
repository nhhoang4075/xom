import type { ComponentPropsWithRef } from "react";
import { FieldFrame, type FieldFrameProps } from "./field-frame.tsx";

export type TextareaFieldProps = ComponentPropsWithRef<"textarea"> & FieldFrameProps;

export function TextareaField({
  label,
  hint,
  error,
  hideLabel,
  id,
  className,
  rows = 3,
  "aria-describedby": describedBy,
  ...rest
}: TextareaFieldProps) {
  return (
    <FieldFrame
      label={label}
      hint={hint}
      error={error}
      hideLabel={hideLabel}
      id={id}
      describedBy={describedBy}
      className={className}
    >
      {(control) => <textarea {...rest} {...control} rows={rows} className="xom-field-control" />}
    </FieldFrame>
  );
}
