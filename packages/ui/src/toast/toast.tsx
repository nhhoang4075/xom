import { Check, CircleAlert, Info, X } from "lucide-react";
import type { HTMLAttributes } from "react";
import { Icon } from "#src/icon/icon.tsx";
import { classNames } from "#src/shared/class-names.ts";
import { Spinner } from "#src/shared/spinner.tsx";
import "./toast.css";

export type ToastKind = "info" | "success" | "error";

export type ToastAction = {
  label: string;
  onClick: () => void;
  loading?: boolean;
};

export type ToastProps = Omit<HTMLAttributes<HTMLDivElement>, "children" | "role"> & {
  kind?: ToastKind;
  message: string;
  action?: ToastAction;
  onDismiss?: () => void;
  dismissLabel?: string;
};

export const DEFAULT_DISMISS_LABEL = "Đóng";

const KIND_ICONS = { info: Info, success: Check, error: CircleAlert } as const;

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
      <span className="xom-toast-mark">
        <Icon icon={KIND_ICONS[kind]} size={16} />
      </span>
      <span className="xom-toast-message">{message}</span>
      {action ? (
        <button
          type="button"
          className="xom-toast-action"
          onClick={action.onClick}
          disabled={action.loading}
          aria-busy={action.loading || undefined}
        >
          {action.loading ? <Spinner /> : null}
          {action.label}
        </button>
      ) : null}
      {onDismiss ? (
        <button type="button" className="xom-toast-dismiss" aria-label={dismissLabel} onClick={onDismiss}>
          <Icon icon={X} size={16} />
        </button>
      ) : null}
    </div>
  );
}
