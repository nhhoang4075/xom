"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { JoinRequest } from "@xom/protocol";
import { Button, type ButtonSize } from "@xom/ui";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { formatRelativeDate } from "#src/lib/relative-date.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./join-request-action.module.css";

async function latestRequest(spaceId: string): Promise<JoinRequest | null> {
  try {
    return await api.myJoinRequest(spaceId);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export function JoinRequestAction({ spaceId, size = "md" }: { spaceId: string; size?: ButtonSize }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const queryKey = ["joinRequests", spaceId, "me"];
  const latest = useQuery({ queryKey, queryFn: () => latestRequest(spaceId), retry: 1 });

  function onError(error: Error) {
    toast.error(error instanceof ApiError ? error.message : "Chưa thực hiện được, thử lại sau");
    if (error instanceof ApiError && error.status === 409) {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["spaces"] });
    }
  }
  const create = useMutation({
    mutationFn: () => api.createJoinRequest(spaceId),
    onSuccess: (request) => {
      queryClient.setQueryData(queryKey, request);
      toast.success("Đã gửi yêu cầu tham gia");
    },
    onError,
  });
  const cancel = useMutation({
    mutationFn: (joinRequestId: string) => api.cancelJoinRequest(joinRequestId),
    onSuccess: () => {
      queryClient.setQueryData(queryKey, null);
      toast.success("Đã huỷ yêu cầu tham gia");
    },
    onError,
  });

  const request = latest.data;
  if (request?.state === "pending") {
    return (
      <div className={styles.pending}>
        <span className={styles.status}>
          <strong>Đang chờ duyệt</strong>
          <time className={styles.sent} dateTime={request.createdAt}>
            đã gửi {formatRelativeDate(request.createdAt).toLocaleLowerCase("vi-VN")}
          </time>
        </span>
        <Button size={size} loading={cancel.isPending} onClick={() => cancel.mutate(request.joinRequestId)}>
          Huỷ yêu cầu
        </Button>
      </div>
    );
  }
  return (
    <Button
      variant="accent"
      size={size}
      disabled={latest.isPending}
      loading={create.isPending}
      onClick={() => create.mutate()}
    >
      Xin tham gia
    </Button>
  );
}
