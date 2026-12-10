"use client";

import { Button } from "@xom/ui";
import { useRouter } from "next/navigation";
import { Soon } from "#src/components/soon.tsx";
import styles from "./loading-cover.module.css";

export type SpaceErrorKind =
  | "forbidden"
  | "kicked"
  | "banned"
  | "not_found"
  | "protocol_mismatch"
  | "replaced"
  | "unavailable"
  | "load_failed";

const TEXT: Record<SpaceErrorKind, string> = {
  forbidden: "Bạn chưa phải thành viên của xóm này.",
  kicked: "Bạn đã bị mời ra khỏi xóm.",
  banned: "Bạn đã bị cấm khỏi xóm.",
  not_found: "Không tìm thấy xóm này.",
  protocol_mismatch: "Có bản mới, tải lại trang.",
  replaced: "Bạn đã mở xóm này ở tab khác.",
  unavailable: "Không vào được xóm.",
  load_failed: "Không mở được xóm này.",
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

export function SpaceError({ kind }: { kind: SpaceErrorKind }) {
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
          {kind === "forbidden" ? (
            <Soon>
              <Button disabled>Xin tham gia</Button>
            </Soon>
          ) : null}
        </div>
      </div>
    </div>
  );
}
