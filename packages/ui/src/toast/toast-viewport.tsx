import type { HTMLAttributes } from "react";
import { classNames } from "#src/shared/class-names.ts";
import "./toast.css";

export type ToastViewportProps = HTMLAttributes<HTMLDivElement>;

export function ToastViewport({ className, ...rest }: ToastViewportProps) {
  return <div {...rest} className={classNames("xom-toast-viewport", className)} />;
}
