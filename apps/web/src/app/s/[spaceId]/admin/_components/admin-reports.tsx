"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { Report } from "@xom/protocol";
import { Button, ConfirmDialog, EmptyState, Icon, Skeleton } from "@xom/ui";
import { Flag } from "lucide-react";
import { useState } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { formatRelativeDate } from "#src/lib/relative-date.ts";
import { REPORT_REASON_LABELS, REPORT_TARGET_LABELS } from "#src/lib/report-labels.ts";
import { useToast } from "#src/providers/toast.tsx";
import { AdminLoadError, AdminSaveError } from "./admin-view.tsx";
import styles from "./space-admin.module.css";

export function AdminReports({ spaceId, queryKey }: { spaceId: string; queryKey: readonly string[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [removing, setRemoving] = useState<Report>();
  const reports = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => api.openReports(spaceId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const resolve = useMutation({
    mutationFn: ({ reportId, removeTarget }: { reportId: string; removeTarget: boolean }) =>
      api.resolveReport(reportId, { state: removeTarget ? "resolved" : "dismissed", removeTarget }),
    onSuccess: async (_, { removeTarget }) => {
      toast.success(removeTarget ? "Đã gỡ nội dung" : "Đã bỏ qua báo cáo");
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      if (error instanceof ApiError && [404, 409].includes(error.status))
        void queryClient.invalidateQueries({ queryKey });
    },
    onSettled: () => setRemoving(undefined),
  });

  if (reports.isPending) return <Skeleton variant="card" />;
  if (!reports.data)
    return <AdminLoadError message="Không tải được báo cáo." retry={() => void reports.refetch()} />;

  const items = reports.data.pages.flatMap((result) => result.items);

  return (
    <>
      <AdminSaveError error={resolve.error} />
      {items.length === 0 ? (
        <div className={styles.surface}>
          <EmptyState
            illustration={<Icon icon={Flag} size={24} />}
            message="Không có báo cáo nào đang chờ xử lý."
          />
        </div>
      ) : (
        <ul className={styles.rows}>
          {items.map((report) => {
            const { reportId, targetKind, targetPreview, reason, note, reporter, createdAt } = report;
            const subject = targetPreview
              ? `${REPORT_TARGET_LABELS[targetKind]} của ${targetPreview.author.displayName}`
              : `${REPORT_TARGET_LABELS[targetKind]} không còn nữa`;
            const saving = resolve.isPending && resolve.variables.reportId === reportId;
            return (
              <li key={reportId} className={`${styles.listRow} ${styles.requestRow}`}>
                <div className={styles.rowMain}>
                  <strong>{subject}</strong>
                  {targetPreview?.text ? <p className={styles.quote}>{targetPreview.text}</p> : null}
                  <span className={styles.meta}>
                    {REPORT_REASON_LABELS[reason]} · {reporter.displayName} báo cáo{" "}
                    <time dateTime={createdAt}>
                      {formatRelativeDate(createdAt).toLocaleLowerCase("vi-VN")}
                    </time>
                  </span>
                  {note ? <span className={styles.meta}>Ghi chú: {note}</span> : null}
                </div>
                <div className={styles.rowButtons}>
                  <Button
                    size="sm"
                    aria-label={`Bỏ qua: ${subject}`}
                    disabled={resolve.isPending}
                    loading={saving && !resolve.variables.removeTarget}
                    onClick={() => resolve.mutate({ reportId, removeTarget: false })}
                  >
                    Bỏ qua
                  </Button>
                  {targetPreview ? (
                    <Button
                      size="sm"
                      variant="danger"
                      aria-label={`Gỡ nội dung: ${subject}`}
                      disabled={resolve.isPending}
                      onClick={() => setRemoving(report)}
                    >
                      Gỡ nội dung
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {reports.hasNextPage ? (
        <Button loading={reports.isFetchingNextPage} onClick={() => void reports.fetchNextPage()}>
          Xem thêm
        </Button>
      ) : null}
      <ConfirmDialog
        title="Gỡ nội dung?"
        description="Nội dung bị xoá với mọi người, và mọi báo cáo về nội dung này được đóng lại."
        confirmLabel="Gỡ nội dung"
        cancelLabel="Huỷ"
        tone="danger"
        open={!!removing}
        loading={resolve.isPending}
        onOpenChange={(open) => {
          if (!open && !resolve.isPending) setRemoving(undefined);
        }}
        onConfirm={() => {
          if (removing) resolve.mutate({ reportId: removing.reportId, removeTarget: true });
        }}
      />
    </>
  );
}
