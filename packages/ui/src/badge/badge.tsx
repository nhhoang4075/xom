import type { HTMLAttributes, ReactNode } from "react";
import { classNames } from "#src/shared/class-names.ts";
import { formatBadgeCount } from "./badge-count.ts";
import "./badge.css";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger" | "owner" | "admin" | "guest";

type NativeBadgeProps = Omit<HTMLAttributes<HTMLSpanElement>, "children" | "role" | "aria-label">;

type SharedBadgeProps = NativeBadgeProps & {
  tone?: BadgeTone;
};

export type LabelBadgeProps = SharedBadgeProps & {
  variant?: "label";
  children: ReactNode;
};

export type CountBadgeProps = SharedBadgeProps & {
  variant: "count";
  count: number;
  max?: number;
};

export type DotBadgeProps = SharedBadgeProps & {
  variant: "dot";
  label: string;
};

export type BadgeProps = LabelBadgeProps | CountBadgeProps | DotBadgeProps;

export function Badge({ tone = "neutral", className, ...props }: BadgeProps) {
  const shared = { className: classNames("xom-badge", className), "data-tone": tone };

  if (props.variant === "count") {
    const { variant, count, max, ...rest } = props;
    return (
      <span {...rest} {...shared} data-variant={variant}>
        {formatBadgeCount(count, max)}
      </span>
    );
  }

  if (props.variant === "dot") {
    const { variant, label, ...rest } = props;
    return <span {...rest} {...shared} data-variant={variant} role="img" aria-label={label} />;
  }

  const { children, ...rest } = props;
  return (
    <span {...rest} {...shared} data-variant="label">
      {children}
    </span>
  );
}
