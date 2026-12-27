"use client";

import { Badge, Icon } from "@xom/ui";
import Link from "next/link";
import { Avatar } from "#src/components/avatar.tsx";
import {
  formatNotificationTime,
  notificationGoTo,
  notificationIcon,
  notificationTarget,
  notificationText,
} from "#src/lib/notifications/notification-display.ts";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";
import styles from "./notification-row.module.css";

export function NotificationRow({
  notification,
  onSelect,
  compact = false,
}: {
  notification: NotificationView;
  onSelect: (notification: NotificationView) => void;
  compact?: boolean;
}) {
  const target = notificationTarget(notification);
  const actor = notification.actor;
  const content = (
    <>
      <span className={styles.leading}>
        {actor ? (
          <span className={styles.photoIcon}>
            <Avatar
              photoKey={actor.photoKey}
              displayName={actor.displayName}
              userId={actor.userId}
              size={32}
            />
            <span className={styles.iconOverlay}>
              <Icon icon={notificationIcon(notification.kind)} size={16} />
            </span>
          </span>
        ) : (
          <span className={styles.kindIcon}>
            <Icon icon={notificationIcon(notification.kind)} size={20} />
          </span>
        )}
      </span>
      <span className={styles.body}>
        <span className={styles.text}>{notificationText(notification)}</span>
        <span className={styles.time}>{formatNotificationTime(notification.t)}</span>
      </span>
      {notificationGoTo(notification) ? <span className={styles.goTo}>Đi tới</span> : null}
      {notification.readAt === null ? <Badge variant="dot" tone="accent" label="Chưa đọc" /> : null}
    </>
  );

  if (target) {
    return (
      <Link
        className={`${styles.row} ${compact ? styles.compact : ""}`}
        href={target}
        onClick={() => onSelect(notification)}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      className={`${styles.row} ${compact ? styles.compact : ""}`}
      onClick={() => onSelect(notification)}
    >
      {content}
    </button>
  );
}
