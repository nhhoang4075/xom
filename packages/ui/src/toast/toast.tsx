import type { HTMLAttributes } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "./toast.css";

export type ToastKind = "info" | "success" | "error";

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type ToastProps = Omit<HTMLAttributes<HTMLDivElement>, "children" | "role"> & {
  kind?: ToastKind;
  message: string;
  action?: ToastAction;
  onDismiss?: () => void;
  dismissLabel?: string;
};

export const DEFAULT_DISMISS_LABEL = "Đóng";

export function Toast({
  kind = "info",
  message,
  action,
  onDismiss,
  dismissLabel = DEFAULT_DISMISS_LABEL,
  className,
  ...rest
}: ToastProps) {
  return (
    <div
      {...rest}
      className={classNames("xom-toast", className)}
      data-kind={kind}
      role={kind === "error" ? "alert" : "status"}
    >
      <span className="xom-toast-message">{message}</span>
      {action ? (
        <button type="button" className="xom-toast-action" onClick={action.onClick}>
          {action.label}
        </button>
      ) : null}
      {onDismiss ? (
        <button type="button" className="xom-toast-dismiss" aria-label={dismissLabel} onClick={onDismiss}>
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}
