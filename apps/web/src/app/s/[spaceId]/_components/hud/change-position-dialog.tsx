"use client";

import { Button, Dialog } from "@xom/ui";

export function ChangePositionDialog({
  open,
  onOpenChange,
  onConfirm,
  disabled = false,
  waiting = false,
  error = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  disabled?: boolean;
  waiting?: boolean;
  error?: string | null;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!waiting) onOpenChange(next);
      }}
      title="Đổi vị trí"
      description={error ?? (waiting ? "Đang đổi vị trí…" : "Đưa nhân vật sang một vị trí khác trong xóm?")}
      actions={
        <>
          <Button disabled={waiting} onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button variant="accent" disabled={disabled || waiting} onClick={onConfirm}>
            Đổi vị trí
          </Button>
        </>
      }
    />
  );
}
