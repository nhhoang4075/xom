import type { ReactNode } from "react";
import { useId } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "#src/shared/visually-hidden.css";
import "./field.css";

export type FieldFrameProps = {
  label: string;
  hint?: string;
  error?: string;
  hideLabel?: boolean;
};

export type FieldControlProps = {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

type FrameProps = FieldFrameProps & {
  id?: string;
  describedBy?: string;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
};

export function FieldFrame({
  label,
  hint,
  error,
  hideLabel = false,
  id,
  describedBy,
  className,
  children,
}: FrameProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const descriptionIds = [describedBy, hint ? hintId : undefined, error ? errorId : undefined]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classNames("xom-field", className)} data-invalid={error ? "" : undefined}>
      <label
        className={classNames("xom-field-label", hideLabel && "xom-visually-hidden")}
        htmlFor={controlId}
      >
        {label}
      </label>
      {children({
        id: controlId,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": descriptionIds || undefined,
      })}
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
