"use client";

import { Button, Dialog } from "@xom/ui";

import { changePositionButtonLabel } from "#src/lib/world/change-position-cooldown.ts";

export function ChangePositionDialog({
  open,
  onOpenChange,
  onConfirm,
  disabled = false,
  waiting = false,
  error = null,
  cooldownSeconds = 0,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  disabled?: boolean;
  waiting?: boolean;
  error?: string | null;
  cooldownSeconds?: number;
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
          <Button variant="accent" disabled={disabled || waiting || cooldownSeconds > 0} onClick={onConfirm}>
            {changePositionButtonLabel(cooldownSeconds)}
          </Button>
        </>
      }
    />
  );
}
