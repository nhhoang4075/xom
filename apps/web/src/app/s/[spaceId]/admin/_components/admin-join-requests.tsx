"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ResolveJoinRequestRequest } from "@xom/protocol";
import { Button, EmptyState, Icon, Skeleton } from "@xom/ui";
import { UserPlus } from "lucide-react";
import { Avatar } from "#src/components/avatar.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { formatRelativeDate } from "#src/lib/relative-date.ts";
import { useToast } from "#src/providers/toast.tsx";
import { AdminLoadError, AdminSaveError } from "./admin-view.tsx";
import styles from "./space-admin.module.css";

type Decision = ResolveJoinRequestRequest["decision"];

export function AdminJoinRequests({
  spaceId,
  adminKey,
  queryKey,
}: {
  spaceId: string;
  adminKey: readonly string[];
  queryKey: readonly string[];
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const requests = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => api.joinRequests(spaceId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const resolve = useMutation({
    mutationFn: ({ joinRequestId, decision }: { joinRequestId: string; decision: Decision }) =>
      api.resolveJoinRequest(joinRequestId, { decision }),
    onSuccess: async (_, { decision }) => {
      toast.success(decision === "approved" ? "Đã chấp nhận yêu cầu" : "Đã từ chối yêu cầu");
      await queryClient.invalidateQueries({ queryKey: decision === "approved" ? adminKey : queryKey });
    },
    onError: (error) => {
      if (error instanceof ApiError && [404, 409].includes(error.status))
        void queryClient.invalidateQueries({ queryKey });
    },
  });

  if (requests.isPending) return <Skeleton variant="card" />;
  if (!requests.data)
    return (
      <AdminLoadError message="Không tải được yêu cầu tham gia." retry={() => void requests.refetch()} />
    );

  const items = requests.data.pages.flatMap((result) => result.items);
  const saving = (joinRequestId: string, decision: Decision) =>
    resolve.isPending &&
    resolve.variables.joinRequestId === joinRequestId &&
    resolve.variables.decision === decision;

  return (
    <>
      <AdminSaveError error={resolve.error} />
      {items.length === 0 ? (
        <div className={styles.surface}>
          <EmptyState
            illustration={<Icon icon={UserPlus} size={24} />}
            message="Không có yêu cầu nào đang chờ duyệt."
          />
        </div>
      ) : (
        <ul className={styles.rows}>
          {items.map(({ joinRequestId, user, createdAt }) => (
            <li key={joinRequestId} className={`${styles.listRow} ${styles.requestRow}`}>
              <Avatar
                userId={user.userId}
                photoKey={user.photoKey}
                displayName={user.displayName}
                size={32}
              />
              <div className={styles.rowMain}>
                <strong>{user.displayName}</strong>
                <span className={styles.meta}>
                  @{user.handle} ·{" "}
                  <time dateTime={createdAt}>
                    đã gửi {formatRelativeDate(createdAt).toLocaleLowerCase("vi-VN")}
                  </time>
                </span>
              </div>
              <div className={styles.rowButtons}>
                <Button
                  size="sm"
                  aria-label={`Từ chối ${user.displayName}`}
                  disabled={resolve.isPending}
                  loading={saving(joinRequestId, "rejected")}
                  onClick={() => resolve.mutate({ joinRequestId, decision: "rejected" })}
                >
                  Từ chối
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  aria-label={`Chấp nhận ${user.displayName}`}
                  disabled={resolve.isPending}
                  loading={saving(joinRequestId, "approved")}
                  onClick={() => resolve.mutate({ joinRequestId, decision: "approved" })}
                >
                  Chấp nhận
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {requests.hasNextPage ? (
        <Button loading={requests.isFetchingNextPage} onClick={() => void requests.fetchNextPage()}>
          Xem thêm
        </Button>
      ) : null}
    </>
  );
}
