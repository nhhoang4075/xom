"use client";

import { Button, Dialog } from "@xom/ui";

export function DeleteMessageDialog({
  open,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title="Xoá tin nhắn"
      description="Tin nhắn sẽ được thay bằng “Tin đã bị xoá” với mọi người trong cuộc trò chuyện."
      actions={
        <>
          <Button onClick={onCancel}>Hủy</Button>
          <Button variant="danger" onClick={onConfirm}>
            Xoá
          </Button>
        </>
      }
    />
  );
}
