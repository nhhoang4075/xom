import { Check } from "lucide-react";
import { type ComponentPropsWithRef, useId } from "react";
import { Icon } from "#src/icon/icon.tsx";
import { classNames } from "#src/shared/class-names.ts";
import "./checkbox.css";

export type CheckboxProps = Omit<ComponentPropsWithRef<"input">, "type" | "size" | "children"> & {
  label: string;
  hint?: string;
  error?: string;
};

export function Checkbox({ label, hint, error, id, className, ...rest }: CheckboxProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const descriptionIds = [hint ? hintId : undefined, error ? errorId : undefined].filter(Boolean).join(" ");

  return (
    <div className={classNames("xom-checkbox", className)} data-invalid={error ? "" : undefined}>
      <label className="xom-checkbox-row" htmlFor={controlId}>
        <span className="xom-checkbox-box">
          <input
            {...rest}
            id={controlId}
            type="checkbox"
            className="xom-checkbox-input"
            aria-invalid={error ? true : undefined}
            aria-describedby={descriptionIds || undefined}
          />
          <Icon icon={Check} size={16} className="xom-checkbox-mark" />
        </span>
        <span>{label}</span>
      </label>
      {hint ? (
        <p id={hintId} className="xom-checkbox-hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="xom-checkbox-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
