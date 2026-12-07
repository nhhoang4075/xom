import { Search } from "lucide-react";
import type { ComponentPropsWithRef } from "react";
import { Icon } from "#src/icon/icon.tsx";
import { FieldFrame, type FieldFrameProps } from "./field-frame.tsx";

export type FieldProps = Omit<ComponentPropsWithRef<"input">, "size"> & FieldFrameProps;

export function Field({
  label,
  hint,
  error,
  hideLabel,
  id,
  className,
  type = "text",
  "aria-describedby": describedBy,
  ...rest
}: FieldProps) {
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
      {(control) =>
        type === "search" ? (
          <span className="xom-field-search">
            <Icon icon={Search} size={16} />
            <input {...rest} {...control} type={type} className="xom-field-control" />
          </span>
        ) : (
          <input {...rest} {...control} type={type} className="xom-field-control" />
        )
      }
    </FieldFrame>
  );
}
