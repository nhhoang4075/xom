"use client";

import type { ComponentPropsWithRef } from "react";
import { classNames } from "#src/shared/class-names.ts";
import { Spinner } from "#src/shared/spinner.tsx";
import { Tooltip } from "#src/tooltip/tooltip.tsx";
import "#src/shared/visually-hidden.css";
import "./button.css";

export type ButtonSize = "sm" | "md" | "lg";
export type ButtonShape = "rounded" | "pill";
export type LabelledButtonVariant = "primary" | "accent" | "secondary" | "ghost" | "danger";

type NativeButtonProps = Omit<ComponentPropsWithRef<"button">, "aria-label">;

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
  tooltip?: string;
  shortcut?: string;
};

export type ButtonProps = LabelledButtonProps | IconButtonProps;

export const DEFAULT_LOADING_LABEL = "Đang…";

export function Button(props: ButtonProps) {
  if (props.variant === "icon") {
    const { tooltip, shortcut, ...button } = props;
    return (
      <Tooltip content={tooltip ?? button["aria-label"]} shortcut={shortcut}>
        <ButtonElement {...button} />
      </Tooltip>
    );
  }
  return <ButtonElement {...props} />;
}

function ButtonElement({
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
          <Spinner />
          <span className="xom-visually-hidden">{loadingLabel}</span>
        </>
      ) : null}
    </button>
  );
}
