import { classNames } from "#src/shared/class-names.ts";
import "./logo.css";

export const PRODUCT_NAME = "Xóm";

export type LogoProps = {
  variant?: "color" | "mono";
  size?: "md" | "lg";
  wordmark?: boolean;
  className?: string;
};

export function Logo({ variant = "color", size = "md", wordmark = true, className }: LogoProps) {
  return (
    <span className={classNames("xom-logo", className)} data-variant={variant} data-size={size}>
      <svg
        className="xom-logo-mark"
        viewBox="0 0 48 48"
        role={wordmark ? undefined : "img"}
        aria-label={wordmark ? undefined : PRODUCT_NAME}
        aria-hidden={wordmark ? true : undefined}
        focusable="false"
      >
        <path className="xom-logo-house" d="M24 6l18 14v17H22l-12 7v-7H6V20z" />
        <circle className="xom-logo-left" cx="17" cy="28" r="3.2" />
        <circle className="xom-logo-right" cx="31" cy="28" r="3.2" />
      </svg>
      {wordmark ? <span className="xom-logo-wordmark">{PRODUCT_NAME}</span> : null}
    </span>
  );
}
