"use client";

import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ReactElement, ReactNode } from "react";
import { Button } from "#src/button/button.tsx";
import { Icon } from "#src/icon/icon.tsx";
import { DialogLayerContext } from "#src/shared/dialog-layer.ts";
import { useOverflowing } from "./use-overflowing.ts";
import { useReturnFocus } from "./use-return-focus.ts";
import "./dialog.css";

export type DialogSize = "md" | "wide";

export type DialogProps = {
  title: string;
  description?: string;
  size?: DialogSize;
  trigger?: ReactElement;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  actions?: ReactNode;
  closeLabel?: string;
  children?: ReactNode;
};

export function Dialog({
  title,
  description,
  size = "md",
  trigger,
  open,
  defaultOpen,
  onOpenChange,
  actions,
  closeLabel = "Đóng",
  children,
}: DialogProps) {
  const returnFocus = useReturnFocus();
  const body = useOverflowing();

  return (
    <DialogPrimitive.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="xom-dialog-scrim">
          <DialogPrimitive.Content
            {...returnFocus}
            {...(description ? {} : { "aria-describedby": undefined })}
            className="xom-dialog"
            data-size={size}
            data-scrolls={body.overflowing || undefined}
          >
            <DialogLayerContext.Provider value={true}>
              <div className="xom-dialog-header">
                <DialogPrimitive.Title className="xom-dialog-title">{title}</DialogPrimitive.Title>
                {description ? (
                  <DialogPrimitive.Description className="xom-dialog-description">
                    {description}
                  </DialogPrimitive.Description>
                ) : null}
              </div>
              {children ? (
                <div className="xom-dialog-body" ref={body.ref}>
                  <div className="xom-dialog-content">{children}</div>
                </div>
              ) : null}
              {actions ? <div className="xom-dialog-actions">{actions}</div> : null}
              <DialogPrimitive.Close asChild>
                <Button variant="icon" size="sm" className="xom-dialog-close" aria-label={closeLabel}>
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
