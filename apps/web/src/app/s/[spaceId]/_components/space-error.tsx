"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@xom/ui";
import { useRouter } from "next/navigation";
import { FormError } from "#src/components/form-message.tsx";
import { JoinRequestAction } from "#src/components/join-request-action.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./loading-cover.module.css";

export type SpaceErrorKind =
  | "forbidden"
  | "kicked"
  | "banned"
  | "not_found"
  | "protocol_mismatch"
  | "replaced"
  | "unavailable"
  | "load_failed"
  | "unsupported_browser";

const TEXT: Record<SpaceErrorKind, string> = {
  forbidden: "Bạn chưa phải thành viên của xóm này.",
  kicked: "Bạn đã bị mời ra khỏi xóm.",
  banned: "Bạn đã bị cấm khỏi xóm.",
  not_found: "Không tìm thấy xóm này.",
  protocol_mismatch: "Có bản mới, tải lại trang.",
  replaced: "Bạn đã mở xóm này ở tab khác.",
  unavailable: "Không vào được xóm.",
  load_failed: "Không mở được xóm này.",
  unsupported_browser:
    "Trình duyệt này không vẽ được bản đồ. Bật tăng tốc phần cứng hoặc dùng Chrome, Edge, Firefox, Safari mới",
};

export function spaceErrorKind(detail: string | undefined): SpaceErrorKind {
  if (detail === "removed") return "kicked";
  if (
    detail === "forbidden" ||
    detail === "banned" ||
    detail === "not_found" ||
    detail === "protocol_mismatch" ||
    detail === "replaced"
  )
    return detail;
  return "unavailable";
}

function JoinFromLink({ spaceId }: { spaceId: string }) {
  const space = useQuery({ queryKey: ["spaces", spaceId], queryFn: () => api.space(spaceId), retry: 1 });
  const join = useMutation({
    mutationFn: () => api.joinSpace(spaceId),
    onSuccess: () => window.location.reload(),
  });
  if (!space.data || space.data.visibility === "private") return null;
  if (space.data.joinPolicy === "approval") return <JoinRequestAction spaceId={spaceId} />;
  return (
    <>
      <Button variant="accent" loading={join.isPending} onClick={() => join.mutate()}>
        Tham gia xóm
      </Button>
      {join.error ? (
        <FormError>
          {join.error instanceof ApiError ? join.error.message : "Không tham gia được, thử lại sau"}
        </FormError>
      ) : null}
    </>
  );
}

export function SpaceError({ kind, spaceId }: { kind: SpaceErrorKind; spaceId: string }) {
  const router = useRouter();
  const reloadable = kind === "protocol_mismatch" || kind === "replaced";
  return (
    <div className={styles.cover} role="alert">
      <div className={styles.column}>
        <p className={styles.name}>{TEXT[kind]}</p>
        <div className={styles.actions}>
          {reloadable ? (
            <Button variant="primary" onClick={() => window.location.reload()}>
              {kind === "protocol_mismatch" ? "Tải lại trang" : "Mở lại ở tab này"}
            </Button>
          ) : null}
          <Button variant={reloadable ? "secondary" : "primary"} onClick={() => router.push("/")}>
            Về trang chính
          </Button>
          {kind === "forbidden" ? <JoinFromLink spaceId={spaceId} /> : null}
        </div>
      </div>
    </div>
  );
}
