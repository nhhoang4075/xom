"use client";

import { AlertDialog } from "radix-ui";
import type { ReactElement } from "react";
import { Button } from "#src/button/button.tsx";
import { DialogLayerContext } from "#src/shared/dialog-layer.ts";
import type { DialogSize } from "./dialog.tsx";
import { useReturnFocus } from "./use-return-focus.ts";
import "./dialog.css";

export type ConfirmDialogProps = {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  tone?: "primary" | "danger";
  loading?: boolean;
  size?: DialogSize;
  trigger?: ReactElement;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  tone = "primary",
  loading = false,
  size = "md",
  trigger,
  open,
  defaultOpen,
  onOpenChange,
}: ConfirmDialogProps) {
  const returnFocus = useReturnFocus();

  return (
    <AlertDialog.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {trigger ? <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger> : null}
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="xom-dialog-scrim">
          <AlertDialog.Content
            onOpenAutoFocus={returnFocus.onOpenAutoFocus}
            onCloseAutoFocus={returnFocus.onCloseAutoFocus}
            className="xom-dialog"
            data-size={size}
          >
            <DialogLayerContext.Provider value={true}>
              <div className="xom-dialog-header">
                <AlertDialog.Title className="xom-dialog-title">{title}</AlertDialog.Title>
                <AlertDialog.Description className="xom-dialog-description">
                  {description}
                </AlertDialog.Description>
              </div>
              <div className="xom-dialog-actions">
                <AlertDialog.Cancel asChild>
                  <Button>{cancelLabel}</Button>
                </AlertDialog.Cancel>
                <Button variant={tone} loading={loading} onClick={onConfirm}>
                  {confirmLabel}
                </Button>
              </div>
            </DialogLayerContext.Provider>
          </AlertDialog.Content>
        </AlertDialog.Overlay>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
