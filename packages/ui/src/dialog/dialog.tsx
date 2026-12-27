"use client";

import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ReactElement, ReactNode } from "react";
import { Button, type ButtonSize } from "#src/button/button.tsx";
import { Icon } from "#src/icon/icon.tsx";
import { DialogLayerContext } from "#src/shared/dialog-layer.ts";
import { useOverflowing } from "./use-overflowing.ts";
import { useReturnFocus } from "./use-return-focus.ts";
import "#src/shared/visually-hidden.css";
import "./dialog.css";

const FIRST_FOCUS = [".xom-dialog-body", ".xom-dialog-actions"]
  .map((area) => `${area} :is(input, select, textarea, button, a[href], [tabindex]):not([disabled])`)
  .join(", ");

function findFirstFocusTarget(content: HTMLElement): HTMLElement | undefined {
  return [...content.querySelectorAll<HTMLElement>(FIRST_FOCUS)].find((element) => {
    if (element.matches(":disabled, [disabled], [aria-disabled='true']") || element.tabIndex < 0) {
      return false;
    }

    let ancestor: HTMLElement | null = element;
    while (ancestor) {
      if (
        ancestor.hasAttribute("hidden") ||
        ancestor.hasAttribute("inert") ||
        ancestor.getAttribute("aria-hidden") === "true"
      ) {
        return false;
      }

      const style = window.getComputedStyle(ancestor);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") {
        return false;
      }

      if (ancestor === content) break;
      ancestor = ancestor.parentElement;
    }

    return true;
  });
}

export type DialogSize = "md" | "wide" | "full";

export type DialogProps = {
  title: string;
  hideTitle?: boolean;
  contentClassName?: string;
  description?: string;
  size?: DialogSize;
  trigger?: ReactElement;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  actions?: ReactNode;
  headerAction?: ReactNode;
  scrim?: "blur" | "plain";
  placement?: "center" | "left";
  closeLabel?: string;
  closeButtonSize?: ButtonSize;
  children?: ReactNode;
};

export function Dialog({
  title,
  hideTitle = false,
  contentClassName,
  description,
  size = "md",
  trigger,
  open,
  defaultOpen,
  onOpenChange,
  actions,
  headerAction,
  scrim = "blur",
  placement = "center",
  closeLabel = "Đóng",
  closeButtonSize = "sm",
  children,
}: DialogProps) {
  const returnFocus = useReturnFocus();
  const body = useOverflowing();

  return (
    <DialogPrimitive.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="xom-dialog-scrim" data-scrim={scrim} data-placement={placement}>
          <DialogPrimitive.Content
            {...returnFocus}
            onOpenAutoFocus={(event) => {
              returnFocus.onOpenAutoFocus();
              const content = event.target as HTMLElement;
              const firstTarget = findFirstFocusTarget(content);
              event.preventDefault();
              if (firstTarget && !firstTarget.hasAttribute("data-xom-tooltip-trigger")) {
                firstTarget.focus();
              } else {
                content.focus();
              }
            }}
            {...(description ? {} : { "aria-describedby": undefined })}
            className="xom-dialog"
            data-size={size}
            data-placement={placement}
            data-scrolls={body.overflowing || undefined}
          >
            <DialogLayerContext.Provider value={true}>
              <div className={hideTitle ? "xom-visually-hidden" : "xom-dialog-header"}>
                {headerAction ? (
                  <div className="xom-dialog-heading">
                    <DialogPrimitive.Title className="xom-dialog-title">{title}</DialogPrimitive.Title>
                    {headerAction}
                  </div>
                ) : (
                  <DialogPrimitive.Title className="xom-dialog-title">{title}</DialogPrimitive.Title>
                )}
                {description ? (
                  <DialogPrimitive.Description className="xom-dialog-description">
                    {description}
                  </DialogPrimitive.Description>
                ) : null}
              </div>
              {children ? (
                <div className="xom-dialog-body" ref={body.ref}>
                  <div className={contentClassName ?? "xom-dialog-content"}>{children}</div>
                </div>
              ) : null}
              {actions ? <div className="xom-dialog-actions">{actions}</div> : null}
              <DialogPrimitive.Close asChild>
                <Button
                  variant="icon"
                  size={closeButtonSize}
                  className="xom-dialog-close"
                  aria-label={closeLabel}
                >
                  <Icon icon={X} size={16} />
                </Button>
              </DialogPrimitive.Close>
            </DialogLayerContext.Provider>
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
