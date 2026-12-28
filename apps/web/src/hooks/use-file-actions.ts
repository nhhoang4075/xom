"use client";

import type { FileDto } from "@xom/protocol";
import { useCallback, useState } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { useToast } from "#src/providers/toast.tsx";

type FileAction = "download" | "delete" | "restore";

type UseFileActionsOptions = {
  onChanged?: () => void | Promise<void>;
};

function failureMessage(error: unknown, action: FileAction): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return "Bạn không có quyền";
    if (error.status === 404) return "Tài liệu không còn nữa";
    if (error.status === 409 && action === "restore") return "Tài liệu này chưa bị xoá";
  }
  if (action === "download") return "Không tải được tài liệu";
  if (action === "delete") return "Không thể xoá tài liệu";
  return "Không thể khôi phục tài liệu";
}

type DownloadableFile = Pick<FileDto, "fileId" | "contentType">;

function openFileUrl(url: string, file: DownloadableFile) {
  const anchor = document.createElement("a");
  anchor.href = url;
  if (file.contentType === "application/pdf" || file.contentType.startsWith("image/")) {
    anchor.target = "_blank";
    anchor.rel = "noopener";
  }
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

export function useFileActions({ onChanged }: UseFileActionsOptions = {}) {
  const { toast } = useToast();
  const [pendingFileIds, setPendingFileIds] = useState<Set<string>>(() => new Set());
  const [removeTarget, setRemoveTarget] = useState<FileDto | null>(null);

  const begin = useCallback((fileId: string) => {
    setPendingFileIds((current) => new Set(current).add(fileId));
  }, []);

  const finish = useCallback((fileId: string) => {
    setPendingFileIds((current) => {
      const next = new Set(current);
      next.delete(fileId);
      return next;
    });
  }, []);

  const refreshAfterChange = useCallback(async () => {
    try {
      await onChanged?.();
    } catch {
      toast.error("Không tải lại được danh sách tài liệu");
    }
  }, [onChanged, toast]);

  const download = useCallback(
    async (file: DownloadableFile) => {
      if (pendingFileIds.has(file.fileId)) return;
      begin(file.fileId);
      try {
        const result = await api.fileDownloadUrl(file.fileId);
        openFileUrl(result.url, file);
      } catch (error) {
        toast.error(failureMessage(error, "download"));
      } finally {
        finish(file.fileId);
      }
    },
    [begin, finish, pendingFileIds, toast],
  );

  const remove = useCallback(
    (file: FileDto) => {
      if (pendingFileIds.has(file.fileId)) return;
      setRemoveTarget(file);
    },
    [pendingFileIds],
  );

  const cancelRemove = useCallback(() => {
    if (removeTarget && pendingFileIds.has(removeTarget.fileId)) return;
    setRemoveTarget(null);
  }, [pendingFileIds, removeTarget]);

  const confirmRemove = useCallback(async () => {
    if (!removeTarget || pendingFileIds.has(removeTarget.fileId)) return;
    const target = removeTarget;
    begin(target.fileId);
    try {
      await api.deleteFile(target.fileId);
      setRemoveTarget(null);
      await refreshAfterChange();
    } catch (error) {
      toast.error(failureMessage(error, "delete"));
    } finally {
      finish(target.fileId);
    }
  }, [begin, finish, pendingFileIds, refreshAfterChange, removeTarget, toast]);

  const restore = useCallback(
    async (file: FileDto) => {
      if (pendingFileIds.has(file.fileId)) return;
      begin(file.fileId);
      try {
        await api.restoreFile(file.fileId);
        await refreshAfterChange();
      } catch (error) {
        toast.error(failureMessage(error, "restore"));
      } finally {
        finish(file.fileId);
      }
    },
    [begin, finish, pendingFileIds, refreshAfterChange, toast],
  );

  const isPending = useCallback((fileId: string) => pendingFileIds.has(fileId), [pendingFileIds]);
  const isRemoving = removeTarget !== null && pendingFileIds.has(removeTarget.fileId);

  return {
    download,
    remove,
    restore,
    removeTarget,
    cancelRemove,
    confirmRemove,
    isPending,
    isRemoving,
  };
}
