"use client";

import { Icon, Popover } from "@xom/ui";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import styles from "./notification-bell.module.css";
import { Soon } from "./soon.tsx";

export function NotificationBell({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      label="Thông báo"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <button type="button" className={className} aria-label="Thông báo">
          <Icon icon={Bell} />
        </button>
      }
    >
      <div className={styles.head}>
        <span className={styles.title}>Thông báo</span>
        <Soon>
          <button type="button" className={styles.markAll} disabled>
            Đánh dấu đã đọc hết
          </button>
        </Soon>
      </div>
      <p className={styles.empty}>Bạn chưa có thông báo nào</p>
      <Link href="/notifications" className={styles.all} onClick={() => setOpen(false)}>
        Xem tất cả thông báo
      </Link>
    </Popover>
  );
}
