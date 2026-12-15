"use client";

import { Button, Dialog, Icon } from "@xom/ui";
import { Square } from "lucide-react";
import { remainingSeconds } from "#src/lib/world/map-controls.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { canStopRecording } from "#src/lib/world/recorder-controls.ts";
import surface from "./hud/hud-surface.module.css";
import styles from "./recordings.module.css";

type Prompt = NonNullable<WorldModel["recordingPrompt"]>;

export function RecorderNotices({
  model,
  now,
  connected,
  pendingStopSpaceItemIds,
  onStop,
  onAnswer,
}: {
  model: WorldModel;
  now: number;
  connected: boolean;
  pendingStopSpaceItemIds: ReadonlySet<string>;
  onStop: (spaceItemId: string) => void;
  onAnswer: (prompt: Prompt, accept: boolean) => void;
}) {
  const prompt = model.recordingPrompt;
  const zoneName = (id: string) => model.zones.get(id)?.name ?? "Phòng này";
  const late =
    prompt &&
    (model.recorders.get(prompt.spaceItemId)?.recording.status === "recording" ||
      (model.blocked?.zoneId === prompt.zoneId && model.blocked.reason === "recording"));
  const requester = prompt && model.byUser(prompt.byUserId)?.displayName;
  return (
    <>
      {Array.from(model.recorders.values(), ({ zoneId, spaceItemId, recording }) => {
        const live = recording.status === "recording";
        return (
          <div
            key={spaceItemId}
            className={`${surface.surface} ${styles.notice}`}
            role="status"
            aria-label={live ? `Đang ghi hình ${zoneName(zoneId)}` : undefined}
            data-recorder=""
            data-live={live || undefined}
          >
            {live ? (
              <>
                <span aria-hidden="true" className={styles.light} />
                <strong>REC</strong>
              </>
            ) : null}
            {live ? null : <span className={surface.ellipsis}>{zoneName(zoneId)}</span>}
            {live ? null : <span>Chờ đồng ý ghi hình</span>}
            {live && canStopRecording(model.role, model.selfUserId, recording.byUserId) ? (
              <Button
                size="sm"
                className={styles.stop}
                aria-label="Dừng ghi hình"
                disabled={pendingStopSpaceItemIds.has(spaceItemId)}
                onClick={() => onStop(spaceItemId)}
              >
                <Icon icon={Square} size={16} />
              </Button>
            ) : null}
          </div>
        );
      })}
      {connected && prompt && now < prompt.expiresAt ? (
        <Dialog
          key={prompt.recordingId}
          open
          title={late ? `${zoneName(prompt.zoneId)} đang ghi hình` : "Đồng ý ghi hình?"}
          description={
            late
              ? "Bạn cần đồng ý ghi hình để vào phòng. Nếu từ chối, bạn sẽ ở ngoài."
              : `${requester ?? "Một người"} muốn ghi hình tại ${zoneName(prompt.zoneId)}. Chỉ bắt đầu khi mọi người đồng ý.`
          }
          closeLabel="Đóng và từ chối"
          onOpenChange={(open) => {
            if (!open) onAnswer(prompt, false);
          }}
          actions={
            <>
              <Button onClick={() => onAnswer(prompt, false)}>Từ chối</Button>
              <Button variant="accent" onClick={() => onAnswer(prompt, true)}>
                Đồng ý
              </Button>
            </>
          }
        >
          <p>
            Bản ghi gồm hình ảnh từ camera, âm thanh từ mic và màn hình được chia sẻ trong phòng. Mọi thành
            viên của xóm có thể tải bản ghi trong 30 ngày.
          </p>
          <p className={styles.countdown}>
            Còn <span role="timer">{remainingSeconds(prompt.expiresAt, Math.max(prompt.t, now))} giây</span>{" "}
            để trả lời. Đóng hộp thoại sẽ từ chối.
          </p>
        </Dialog>
      ) : null}
    </>
  );
}
