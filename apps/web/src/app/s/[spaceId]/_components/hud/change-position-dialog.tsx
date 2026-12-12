"use client";

import { Button, Dialog } from "@xom/ui";

export function ChangePositionDialog({
  open,
  onOpenChange,
  onConfirm,
  disabled = false,
  waiting = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  disabled?: boolean;
  waiting?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Đổi vị trí"
      description={
        waiting ? "Vui lòng chờ vài giây rồi thử lại." : "Đưa nhân vật sang một vị trí khác trong xóm?"
      }
      actions={
        <>
          <Button onClick={() => onOpenChange(false)}>Huỷ</Button>
          <Button variant="accent" disabled={disabled || waiting} onClick={onConfirm}>
            Đổi vị trí
          </Button>
        </>
      }
    />
  );
}
