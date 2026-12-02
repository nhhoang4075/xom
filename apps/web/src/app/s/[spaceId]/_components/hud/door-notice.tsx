"use client";

import { Button, Card } from "@xom/ui";
import type { BlockedView, MyKnock } from "#src/lib/world/model.ts";

const RESOLVED_TEXT: Record<Exclude<MyKnock["status"], "pending">, string> = {
  accepted: "Đã được cho vào. Hãy bước vào phòng.",
  declined: "Yêu cầu vào phòng bị từ chối.",
  expired: "Yêu cầu vào phòng đã hết hạn.",
  cancelled: "Đã huỷ yêu cầu vào phòng.",
};

export function DoorNotice({
  inZone,
  blocked,
  blockedZoneName,
  myKnock,
  myKnockZoneName,
  onKnock,
  onCancelKnock,
}: {
  inZone: boolean;
  blocked: BlockedView | null;
  blockedZoneName: string | undefined;
  myKnock: MyKnock | null;
  myKnockZoneName: string | undefined;
  onKnock: (zoneId: string) => void;
  onCancelKnock: (zoneId: string) => void;
}) {
  return (
    <>
      {blocked && !inZone ? (
        <Card padding="none" className="hud-card hud-notice" role="status">
          {blocked.canKnock ? (
            <>
              <span className="hud-line">
                <span className="hud-ellipsis">{blockedZoneName ?? "Phòng này"}</span>
                <span>đang khoá.</span>
              </span>
              <Button size="sm" shape="pill" variant="accent" onClick={() => onKnock(blocked.zoneId)}>
                Xin vào
              </Button>
            </>
          ) : (
            <span className="hud-line">
              <span className="hud-ellipsis">{blockedZoneName ?? "Phòng này"}</span>
              <span>{myKnock?.status === "pending" ? "— đang chờ trả lời" : "không vào được lúc này."}</span>
            </span>
          )}
        </Card>
      ) : null}
      {myKnock?.status === "pending" ? (
        <Card padding="none" className="hud-card hud-notice" role="status">
          <span className="hud-line">
            <span>Đang chờ vào</span>
            <span className="hud-ellipsis">{myKnockZoneName ?? "phòng"}…</span>
          </span>
          <Button size="sm" shape="pill" onClick={() => onCancelKnock(myKnock.zoneId)}>
            Huỷ
          </Button>
        </Card>
      ) : null}
      {myKnock && myKnock.status !== "pending" && !inZone ? (
        <Card padding="none" className="hud-card hud-notice" role="status">
          <span>{RESOLVED_TEXT[myKnock.status]}</span>
        </Card>
      ) : null}
    </>
  );
}
