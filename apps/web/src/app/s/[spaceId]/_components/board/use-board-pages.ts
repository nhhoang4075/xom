"use client";

import type { BoardPage } from "@xom/protocol";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { currentPage } from "#src/lib/collab/board-page-status.ts";
import { useToast } from "#src/providers/toast.tsx";

export const PAGE_LIMIT = 30;

const LIMIT_MESSAGE = `Xóm đã đủ ${PAGE_LIMIT} trang. Hãy xoá bớt một trang trước.`;

const CONFLICT = {
  create: LIMIT_MESSAGE,
  duplicate: LIMIT_MESSAGE,
  remove: "Trang đang có người mở nên chưa xoá được.",
  show: "Trang đang có người mở ở bảng khác. Bạn chỉ có thể Tạo bản sao.",
  rename: "Chưa đổi được tên trang, thử lại sau.",
} as const;

type Action = keyof typeof CONFLICT;

export function describeFailure(error: unknown, action: Action): string {
  if (error instanceof ApiError) {
    if (error.status === 409) return CONFLICT[action];
    if (error.status === 403) return "Khách chỉ được xem, không đổi được trang.";
    if (error.status === 503) return "Chưa sao chép được trang, thử lại sau.";
  }
  return "Có lỗi xảy ra, thử lại sau.";
}

export function useBoardPages(spaceId: string, itemId: string) {
  const { toast } = useToast();
  const [pages, setPages] = useState<BoardPage[] | null>(null);
  const [opened, setOpened] = useState<BoardPage | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setPages((await api.boardPages(spaceId)).items);
    } catch {
      toast.error("Không tải được danh sách trang.");
    }
  }, [spaceId, toast]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    api.openBoardPage(itemId).then(
      async (result) => {
        if (!live) return;
        setOpened(result.page);
        await refresh();
        if (live) setLoading(false);
      },
      () => {
        if (!live) return;
        toast.error("Không mở được trang của bảng trắng.");
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
  }, [itemId, refresh, toast]);

  const run = useCallback(
    async (action: Action, call: () => Promise<unknown>): Promise<boolean> => {
      try {
        await call();
        await refresh();
        return true;
      } catch (error) {
        toast.error(describeFailure(error, action));
        await refresh();
        return false;
      }
    },
    [refresh, toast],
  );

  const current = useMemo(() => currentPage(pages, itemId) ?? opened, [pages, itemId, opened]);

  return {
    pages: pages ?? [],
    loading,
    current,
    create: () =>
      run("create", () => api.createBoardPage(spaceId, { name: `Trang ${(pages?.length ?? 0) + 1}` })),
    rename: (pageId: string, name: string) => run("rename", () => api.renameBoardPage(pageId, { name })),
    remove: (pageId: string) => run("remove", () => api.deleteBoardPage(pageId)),
    duplicate: (pageId: string) => run("duplicate", () => api.duplicateBoardPage(pageId)),
    show: (pageId: string) => run("show", () => api.showBoardPage(itemId, { boardPageId: pageId })),
  };
}
