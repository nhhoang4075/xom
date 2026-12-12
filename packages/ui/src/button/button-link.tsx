import type { ComponentPropsWithRef } from "react";
import { classNames } from "#src/shared/class-names.ts";
import type { ButtonShape, ButtonSize, LabelledButtonVariant } from "./button.tsx";
import "./button.css";

export type ButtonLinkProps = Omit<ComponentPropsWithRef<"a">, "href"> & {
  href: string;
  variant?: LabelledButtonVariant;
  size?: ButtonSize;
  shape?: ButtonShape;
};

export function ButtonLink({
  variant = "secondary",
  size = "md",
  shape = "rounded",
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <a
      {...rest}
      className={classNames("xom-btn", className)}
      data-variant={variant}
      data-size={size}
      data-shape={shape}
    >
      <span className="xom-btn-content">{children}</span>
    </a>
  );
}
