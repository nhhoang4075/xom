"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Button, Card, Icon, Logo } from "@xom/ui";
import { Ban, DoorOpen, LockKeyhole, MapPinOff, MonitorX, RefreshCw, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { FormError } from "#src/components/form-message.tsx";
import { JoinRequestAction } from "#src/components/join-request-action.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./space-error.module.css";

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

const notices = {
  forbidden: { title: "Bạn chưa phải thành viên của xóm này", icon: LockKeyhole },
  kicked: { title: "Bạn đã được mời ra khỏi xóm", icon: DoorOpen },
  banned: { title: "Bạn đã bị cấm vào xóm này", icon: Ban },
  not_found: { title: "Không tìm thấy xóm này", icon: MapPinOff },
  protocol_mismatch: { title: "Có bản mới, tải lại trang", icon: RefreshCw },
  replaced: {
    title: "Xóm đang mở ở tab khác",
    detail: "Nếu bạn chuyển sang đây, tab kia sẽ ngắt kết nối với xóm này.",
  },
  unavailable: { title: "Không thể kết nối với xóm", icon: WifiOff },
  load_failed: { title: "Không tải được xóm này", icon: RefreshCw },
  unsupported_browser: {
    title: "Không thể hiển thị xóm",
    detail:
      "Trình duyệt này không vẽ được bản đồ. Bật tăng tốc phần cứng hoặc dùng Chrome, Edge, Firefox, Safari mới",
    icon: MonitorX,
  },
} satisfies Record<SpaceErrorKind, { title: string; detail?: string; icon?: typeof Ban }>;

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
  const notice = notices[kind];
  const reloadable = kind === "protocol_mismatch" || kind === "replaced";
  return (
    <div className={styles.cover} role="alert">
      <Card className={styles.panel}>
        <div aria-hidden="true" className={styles.art}>
          {"icon" in notice ? (
            <Icon icon={notice.icon} size={24} />
          ) : (
            <span className={styles.window}>
              <Logo wordmark={false} />
            </span>
          )}
        </div>
        <h1 className={styles.title}>{notice.title}</h1>
        {"detail" in notice ? <p className={styles.detail}>{notice.detail}</p> : null}
        <div className={styles.actions}>
          {reloadable ? (
            <Button variant="primary" onClick={() => window.location.reload()}>
              {kind === "protocol_mismatch" ? "Tải lại trang" : "Chuyển sang đây"}
            </Button>
          ) : null}
          <Button variant={reloadable ? "secondary" : "primary"} onClick={() => router.push("/")}>
            Về trang chính
          </Button>
          {kind === "forbidden" ? <JoinFromLink spaceId={spaceId} /> : null}
        </div>
      </Card>
    </div>
  );
}
