"use client";

import { Button } from "@xom/ui";
import { useRouter } from "next/navigation";
import { Soon } from "#src/components/soon.tsx";
import styles from "./loading-cover.module.css";

export type SpaceErrorKind = "forbidden" | "kicked" | "banned" | "not_found" | "unavailable" | "load_failed";

const TEXT: Record<SpaceErrorKind, string> = {
  forbidden: "Bạn chưa phải thành viên của xóm này.",
  kicked: "Bạn đã bị mời ra khỏi xóm.",
  banned: "Bạn đã bị cấm khỏi xóm.",
  not_found: "Không tìm thấy xóm này.",
  unavailable: "Không vào được xóm.",
  load_failed: "Không mở được xóm này.",
};

export function spaceErrorKind(detail: string | undefined): SpaceErrorKind {
  if (detail === "removed") return "kicked";
  if (detail === "forbidden" || detail === "banned" || detail === "not_found") return detail;
  return "unavailable";
}

export function SpaceError({ kind }: { kind: SpaceErrorKind }) {
  const router = useRouter();
  return (
    <div className={styles.cover} role="alert">
      <div className={styles.column}>
        <p className={styles.name}>{TEXT[kind]}</p>
        <div className={styles.actions}>
          <Button variant="primary" onClick={() => router.push("/")}>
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
