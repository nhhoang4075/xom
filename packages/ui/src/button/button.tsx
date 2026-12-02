import type { ButtonHTMLAttributes } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "./button.css";

export type ButtonSize = "sm" | "md" | "lg";
export type ButtonShape = "rounded" | "pill";
export type LabelledButtonVariant = "primary" | "accent" | "secondary" | "ghost" | "danger";

type NativeButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label">;

type SharedButtonProps = NativeButtonProps & {
  size?: ButtonSize;
  shape?: ButtonShape;
  loading?: boolean;
  loadingLabel?: string;
};

export type LabelledButtonProps = SharedButtonProps & {
  variant?: LabelledButtonVariant;
  "aria-label"?: string;
};

export type IconButtonProps = SharedButtonProps & {
  variant: "icon";
  "aria-label": string;
};

export type ButtonProps = LabelledButtonProps | IconButtonProps;

export const DEFAULT_LOADING_LABEL = "Đang…";

export function Button({
  variant = "secondary",
  size = "md",
  shape = "rounded",
  loading = false,
  loadingLabel = DEFAULT_LOADING_LABEL,
  type = "button",
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classNames("xom-btn", className)}
      data-variant={variant}
      data-size={size}
      data-shape={shape}
      data-loading={loading || undefined}
    >
      <span className="xom-btn-content">{children}</span>
      {loading ? (
        <>
          <span className="xom-btn-spinner" aria-hidden="true" />
          <span className="xom-btn-status">{loadingLabel}</span>
        </>
      ) : null}
    </button>
  );
}
