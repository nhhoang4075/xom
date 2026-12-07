import type { LucideIcon, LucideProps } from "lucide-react";
import { classNames } from "#src/shared/class-names.ts";
import "./icon.css";

export type IconSize = 16 | 20 | 24;

export const ICON_STROKE_WIDTH = 1.75;

export type IconProps = Omit<LucideProps, "size" | "strokeWidth" | "color" | "ref"> & {
  icon: LucideIcon;
  size?: IconSize;
  label?: string;
};

export function Icon({ icon: Glyph, size = 20, label, className, ...rest }: IconProps) {
  return (
    <Glyph
      {...rest}
      size={size}
      strokeWidth={ICON_STROKE_WIDTH}
      className={classNames("xom-icon", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    />
  );
}
