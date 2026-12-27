"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, EmptyState, Icon, Skeleton } from "@xom/ui";
import { Ban } from "lucide-react";
import { Avatar } from "#src/components/avatar.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { useToast } from "#src/providers/toast.tsx";
import { AdminDate, AdminLoadError, AdminSaveError } from "./admin-view.tsx";
import styles from "./space-admin.module.css";

export function AdminBans({ spaceId, queryKey }: { spaceId: string; queryKey: readonly string[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const bans = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => api.spaceBans(spaceId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const unban = useMutation({
    mutationFn: (userId: string) => api.unbanMember(spaceId, userId),
    onSuccess: async () => {
      toast.success("Đã bỏ cấm");
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  if (bans.isPending) return <Skeleton variant="card" />;
  if (!bans.data)
    return <AdminLoadError message="Không tải được danh sách cấm." retry={() => void bans.refetch()} />;

  const items = bans.data.pages.flatMap((result) => result.items);

  return (
    <>
      <AdminSaveError error={unban.error} />
      {items.length === 0 ? (
        <div className={styles.surface}>
          <EmptyState illustration={<Icon icon={Ban} size={24} />} message="Không có ai bị cấm khỏi xóm." />
        </div>
      ) : (
        <ul className={styles.rows}>
          {items.map(({ user, bannedBy, reason, createdAt }) => (
            <li key={user.userId} className={`${styles.listRow} ${styles.requestRow}`}>
              <Avatar
                userId={user.userId}
                photoKey={user.photoKey}
                displayName={user.displayName}
                size={32}
              />
              <div className={styles.rowMain}>
                <strong>{user.displayName}</strong>
                <span className={styles.meta}>
                  @{user.handle} · {bannedBy ? `${bannedBy.displayName} cấm ngày ` : "Bị cấm ngày "}
                  <AdminDate value={createdAt} />
                </span>
                {reason ? <span className={styles.meta}>Lý do: {reason}</span> : null}
              </div>
              <div className={styles.rowButtons}>
                <Button
                  size="sm"
                  aria-label={`Bỏ cấm ${user.displayName}`}
                  disabled={unban.isPending}
                  loading={unban.isPending && unban.variables === user.userId}
                  onClick={() => unban.mutate(user.userId)}
                >
                  Bỏ cấm
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {bans.hasNextPage ? (
        <Button loading={bans.isFetchingNextPage} onClick={() => void bans.fetchNextPage()}>
          Xem thêm
        </Button>
      ) : null}
    </>
  );
}
