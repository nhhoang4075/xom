"use client";

import type { FileDto, Space } from "@xom/protocol";
import { Button, Dialog, Icon, Menu, type MenuItem } from "@xom/ui";
import { Download, Heart, MoreHorizontal, RotateCcw, Trash2 } from "lucide-react";
import { useFileActions } from "#src/hooks/use-file-actions.ts";
import { canDeleteFile, canRestoreFile } from "#src/lib/files/can-delete-file.ts";

export function FileRowActions({
  file,
  selfUserId,
  role,
  onChanged,
  onThanks,
  trash = false,
}: {
  file: FileDto;
  selfUserId: string;
  role: Space["myRole"];
  onChanged?: () => void | Promise<void>;
  onThanks?: (userId: string, fileId: string) => void;
  trash?: boolean;
}) {
  const actions = useFileActions({ onChanged });
  const pending = actions.isPending(file.fileId);
  const items: MenuItem[] = trash
    ? canRestoreFile(role)
      ? [
          {
            key: "restore",
            label: "Khôi phục",
            icon: RotateCcw,
            disabled: pending,
            onSelect: () => void actions.restore(file),
          },
        ]
      : []
    : [
        {
          key: "download",
          label: "Tải xuống",
          icon: Download,
          disabled: pending,
          onSelect: () => void actions.download(file),
        },
        ...(onThanks && role && role !== "guest" && file.uploader.userId !== selfUserId
          ? [
              {
                key: "thanks",
                label: "Cảm ơn",
                icon: Heart,
                disabled: pending,
                onSelect: () => onThanks(file.uploader.userId, file.fileId),
              },
            ]
          : []),
        ...(canDeleteFile(file, selfUserId, role)
          ? [
              {
                key: "delete",
                label: "Xoá",
                icon: Trash2,
                danger: true,
                disabled: pending,
                onSelect: () => actions.remove(file),
              },
            ]
          : []),
      ];

  return (
    <>
      {items.length > 0 ? (
        <Menu
          align="end"
          trigger={
            <Button
              type="button"
              variant="icon"
              size="sm"
              aria-label={`Thao tác với ${file.name}`}
              aria-busy={pending}
              disabled={pending}
            >
              <Icon icon={MoreHorizontal} size={16} />
            </Button>
          }
          items={items}
        />
      ) : null}
      <Dialog
        open={actions.removeTarget?.fileId === file.fileId}
        onOpenChange={(open) => {
          if (!open && !actions.isRemoving) actions.cancelRemove();
        }}
        title="Xoá tài liệu?"
        description="Tài liệu được giữ trong thùng rác 30 ngày. Chủ xóm và quản trị viên có thể khôi phục."
        actions={
          <>
            <Button type="button" disabled={actions.isRemoving} onClick={actions.cancelRemove}>
              Huỷ
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={actions.isRemoving}
              onClick={() => void actions.confirmRemove()}
            >
              {actions.isRemoving ? "Đang lưu…" : "Xoá"}
            </Button>
          </>
        }
      />
    </>
  );
}
