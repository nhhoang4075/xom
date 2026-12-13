"use client";

import { KNOCK_TTL_MS } from "@xom/core/rules";
import { Button, Icon } from "@xom/ui";
import { Lock, MessageCircle } from "lucide-react";
import { type CSSProperties, useRef } from "react";
import type { BlockedView, MyKnock } from "#src/lib/world/model.ts";
import styles from "./door-notice.module.css";
import surface from "./hud-surface.module.css";

const NO_ANSWER_TEXT = "Chưa ai mở cửa. Thử lại sau hoặc nhắn tin";

const RESOLVED_TEXT: Record<"accepted" | "cancelled", string> = {
  accepted: "Đã được cho vào. Hãy bước vào phòng.",
  cancelled: "Đã huỷ yêu cầu vào phòng.",
};

export function DoorNotice({
  inZone,
  blocked,
  blockedZoneName,
  myKnock,
  myKnockZoneName,
  now,
  onKnock,
  onCancelKnock,
  onOpenChat,
}: {
  inZone: boolean;
  blocked: BlockedView | null;
  blockedZoneName: string | undefined;
  myKnock: MyKnock | null;
  myKnockZoneName: string | undefined;
  now: number;
  onKnock: (zoneId: string) => void;
  onCancelKnock: (zoneId: string) => void;
  onOpenChat: () => void;
}) {
  const startedAt = useRef({ zoneId: "", at: now });
  if (myKnock?.status === "pending" && startedAt.current.zoneId !== myKnock.zoneId) {
    startedAt.current = { zoneId: myKnock.zoneId, at: now };
  }
  const elapsed = Math.min(1, Math.max(0, (now - startedAt.current.at) / KNOCK_TTL_MS));
  const zoneName = blockedZoneName ?? "Phòng này";

  return (
    <>
      {blocked && !inZone && blocked.canKnock && myKnock?.status !== "pending" ? (
        <div className={`${surface.surface} ${styles.card}`} role="status">
          <span className={styles.chip}>
            <Icon icon={Lock} />
          </span>
          <span className={`${styles.text} ${surface.ellipsis}`}>{zoneName} đang khoá</span>
          <Button size="sm" shape="pill" variant="accent" onClick={() => onKnock(blocked.zoneId)}>
            Xin vào
          </Button>
        </div>
      ) : null}
      {myKnock?.status === "pending" ? (
        <div className={`${surface.surface} ${styles.pending}`} role="status">
          <div className={styles.pendingRow}>
            <span className={`${styles.text} ${surface.ellipsis}`}>
              Đang chờ người trong {myKnockZoneName ?? "phòng"} trả lời…
            </span>
            <Button size="sm" shape="pill" onClick={() => onCancelKnock(myKnock.zoneId)}>
              Huỷ
            </Button>
          </div>
          <div className={styles.bar}>
            <i style={{ "--elapsed": elapsed } as CSSProperties} />
          </div>
        </div>
      ) : null}
      {myKnock && !inZone && (myKnock.status === "declined" || myKnock.status === "expired") ? (
        <div className={`${surface.surface} ${styles.wait}`} role="status">
          <span className={styles.text}>{NO_ANSWER_TEXT}</span>
          <div className={styles.actions}>
            <Button size="sm" shape="pill" variant="accent" onClick={() => onKnock(myKnock.zoneId)}>
              Thử lại
            </Button>
            <Button size="sm" shape="pill" onClick={onOpenChat}>
              <Icon icon={MessageCircle} size={16} />
              Nhắn tin
            </Button>
          </div>
        </div>
      ) : null}
      {myKnock && !inZone && (myKnock.status === "accepted" || myKnock.status === "cancelled") ? (
        <div className={`${surface.surface} ${styles.wait}`} role="status">
          <span className={styles.text}>{RESOLVED_TEXT[myKnock.status]}</span>
        </div>
      ) : null}
    </>
  );
}
