"use client";

import { useQuery } from "@tanstack/react-query";
import { Dialog, EmptyState, Icon, Skeleton } from "@xom/ui";
import { Trophy } from "lucide-react";
import { Avatar } from "#src/components/avatar.tsx";
import { RetryNotice } from "#src/components/retry-notice.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./table-tennis-standings-dialog.module.css";

export function TableTennisStandingsDialog({
  spaceId,
  open,
  onOpenChange,
}: {
  spaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const standings = useQuery({
    queryKey: ["table-tennis-standings", spaceId],
    queryFn: () => api.tableTennisStandings(spaceId),
    enabled: open,
    staleTime: 0,
  });
  return (
    <Dialog title="Bảng xếp hạng bóng bàn" open={open} onOpenChange={onOpenChange}>
      {standings.isPending ? <Skeleton /> : null}
      {standings.isError ? (
        <RetryNotice
          message="Không tải được bảng xếp hạng"
          loading={standings.isFetching}
          onRetry={() => void standings.refetch()}
        />
      ) : null}
      {standings.data?.items.length === 0 ? (
        <EmptyState illustration={<Icon icon={Trophy} size={24} />} message="Chưa có trận nào đấu xong" />
      ) : null}
      {standings.data?.items.length ? (
        <ol className={styles.list}>
          {standings.data.items.map(({ user, wins, losses }, index) => (
            <li key={user.userId} className={styles.row} data-place={index + 1}>
              <span className={styles.place}>{index + 1}</span>
              <Avatar
                userId={user.userId}
                photoKey={user.photoKey}
                displayName={user.displayName}
                size={32}
              />
              <span className={styles.name}>{user.displayName}</span>
              <span className={styles.record}>
                <strong>{wins}</strong> thắng · {losses} thua
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </Dialog>
  );
}
