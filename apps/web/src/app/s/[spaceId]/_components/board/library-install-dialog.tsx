"use client";

import { Button, Dialog } from "@xom/ui";

export function LibraryInstallDialog({
  count,
  onConfirm,
  onCancel,
}: {
  count: number | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={count !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title="Thêm vào thư viện hình"
      description={`Thêm ${count ?? 0} mẫu vào thư viện hình của xóm? Mọi người trong xóm sẽ dùng được.`}
      actions={
        <>
          <Button onClick={onCancel}>Hủy</Button>
          <Button variant="primary" onClick={onConfirm}>
            Thêm
          </Button>
        </>
      }
    />
  );
}
