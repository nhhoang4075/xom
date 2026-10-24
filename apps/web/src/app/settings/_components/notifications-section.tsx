import type { NOTIFICATION_CHANNELS, UserSettings } from "@xom/protocol";
import { NOTIFICATION_KINDS } from "@xom/protocol";
import { Button, Switch } from "@xom/ui";
import { useEffect, useRef, useState } from "react";
import type { SaveSettingChange } from "#src/hooks/use-account-settings.ts";
import { useWebPush } from "#src/hooks/use-web-push.ts";
import { pushNeedsSubscription, webPushStatusMessage } from "#src/lib/push/web-push.ts";
import styles from "./notifications-section.module.css";

type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

const CHANNELS: readonly { channel: NotificationChannel; label: string }[] = [
  { channel: "in_app", label: "Trong Xóm" },
  { channel: "push", label: "Trình duyệt" },
  { channel: "email", label: "Email" },
];

const KIND_LABELS: Record<NotificationKind, string> = {
  followed: "Có người theo dõi bạn",
  post_commented: "Bình luận bài đăng của bạn",
  post_reacted: "Cảm xúc với bài đăng của bạn",
  comment_replied: "Trả lời bình luận của bạn",
  thanks_received: "Nhận lời cảm ơn",
  reward_granted: "Nhận thưởng",
  quest_completed: "Hoàn thành nhiệm vụ",
  area_unlocked: "Mở khu mới trong xóm",
  vote_opened: "Bình chọn mới",
  vote_closed: "Kết quả bình chọn",
  meetup_invited: "Lời mời vào sự kiện",
  meetup_starting: "Nhắc sự kiện bạn tham dự",
  meetup_commented: "Bình luận về sự kiện",
  space_invited: "Lời mời vào xóm",
  member_joined: "Thành viên mới vào xóm",
  recap_ready: "Tóm tắt đã sẵn sàng",
  streak_at_risk: "Chuỗi sắp đứt",
  focus_check: "Phiên tập trung: hỏi thăm",
  chat_dm: "Tin nhắn riêng",
  report_resolved: "Báo cáo đã được xử lý",
  knock: "Xin vào, cần duyệt",
  mention: "Nhắc đến",
  weekly_digest: "Tổng kết tuần của xóm",
  "join.requested": "Có người xin vào xóm",
  "join.resolved": "Kết quả xin vào xóm",
};

export function NotificationsSection({
  settings,
  saveSettingChange,
}: {
  settings: UserSettings;
  saveSettingChange: SaveSettingChange;
}) {
  const push = useWebPush();
  const [pendingKind, setPendingKind] = useState<NotificationKind | null>(null);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const anyPushKindOn = NOTIFICATION_KINDS.some((kind) => settings.notifications[kind]?.push);
  const needsSubscription = pushNeedsSubscription({ status: push.status, anyPushKindOn });
  const [subscribing, setSubscribing] = useState(false);
  const silentTried = useRef(false);
  const statusMessage =
    push.status === "checking" || needsSubscription ? null : webPushStatusMessage(push.status);
  const message = pushMessage ?? statusMessage;
  const pushDisabled =
    push.status === "checking" || push.status === "unsupported" || push.status === "missing-key";

  async function subscribeThisBrowser() {
    setSubscribing(true);
    setPushMessage(null);
    try {
      await push.subscribe();
    } catch (error) {
      setPushMessage(
        error instanceof Error ? error.message : "Không thể bật thông báo trên trình duyệt này.",
      );
    } finally {
      setSubscribing(false);
    }
  }

  useEffect(() => {
    if (!needsSubscription || silentTried.current) return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    silentTried.current = true;
    void push.subscribe().catch((error: unknown) => {
      setPushMessage(
        error instanceof Error ? error.message : "Không thể bật thông báo trên trình duyệt này.",
      );
    });
  }, [needsSubscription, push.subscribe]);

  async function changePush(kind: NotificationKind, on: boolean) {
    setPendingKind(kind);
    setPushMessage(null);
    try {
      if (on) {
        await push.subscribe();
        saveSettingChange({ notifications: { [kind]: { push: true } } });
      } else {
        saveSettingChange({ notifications: { [kind]: { push: false } } });
        const hasOtherPushKind = NOTIFICATION_KINDS.some(
          (otherKind) => otherKind !== kind && settings.notifications[otherKind]?.push,
        );
        if (!hasOtherPushKind) await push.unsubscribe();
      }
    } catch (error) {
      setPushMessage(
        error instanceof Error ? error.message : "Không thể cập nhật thông báo trên trình duyệt.",
      );
    } finally {
      setPendingKind(null);
    }
  }

  return (
    <div className={styles.matrix}>
      {needsSubscription ? (
        <div className={styles.prompt} role="status">
          <span>Thông báo trên trình duyệt này chưa được bật.</span>
          <Button size="sm" loading={subscribing} onClick={() => void subscribeThisBrowser()}>
            Bật thông báo
          </Button>
        </div>
      ) : null}
      <div className={`${styles.row} ${styles.head}`}>
        <span className={styles.eyebrow}>Loại</span>
        {CHANNELS.map(({ channel, label }) => (
          <span key={channel} className={`${styles.eyebrow} ${styles.cell}`}>
            {label}
          </span>
        ))}
      </div>
      {NOTIFICATION_KINDS.map((kind) => (
        <div key={kind} className={styles.row}>
          <span className={styles.kind}>{KIND_LABELS[kind]}</span>
          {CHANNELS.map(({ channel, label }) => (
            <span key={channel} className={styles.cell}>
              <Switch
                label={`${KIND_LABELS[kind]}, ${label}`}
                hideLabel
                checked={settings.notifications[kind]?.[channel] ?? false}
                disabled={channel === "push" && (pushDisabled || pendingKind !== null)}
                loading={channel === "push" && pendingKind === kind}
                onCheckedChange={(on) => {
                  if (channel === "push") void changePush(kind, on);
                  else saveSettingChange({ notifications: { [kind]: { [channel]: on } } });
                }}
              />
            </span>
          ))}
        </div>
      ))}
      <p className={message ? styles.pushMessage : styles.note} aria-live="polite">
        {message ?? "Mỗi hàng là một loại thông báo, mỗi cột là một kênh nhận."}
      </p>
    </div>
  );
}
