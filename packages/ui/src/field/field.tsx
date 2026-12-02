import { type InputHTMLAttributes, useId } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "./field.css";

export type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  label: string;
  hint?: string;
  error?: string;
  hideLabel?: boolean;
};

export function Field({
  label,
  hint,
  error,
  hideLabel = false,
  id,
  className,
  "aria-describedby": describedBy,
  ...rest
}: FieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const descriptionIds = [describedBy, hint ? hintId : undefined, error ? errorId : undefined]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classNames("xom-field", className)} data-invalid={error ? "" : undefined}>
      <label className="xom-field-label" htmlFor={controlId} data-hidden={hideLabel ? "" : undefined}>
        {label}
      </label>
      <input
        {...rest}
        id={controlId}
        className="xom-field-control"
        aria-invalid={error ? true : undefined}
        aria-describedby={descriptionIds || undefined}
      />
      {hint ? (
        <p id={hintId} className="xom-field-hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="xom-field-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
