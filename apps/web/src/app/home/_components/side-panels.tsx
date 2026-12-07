"use client";

import { Card, EmptyState, Icon } from "@xom/ui";
import { CalendarDays, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import page from "#src/components/page.module.css";
import styles from "./side-panels.module.css";

export function SidePanels() {
  const router = useRouter();
  const explore = { label: "Khám phá xóm", onClick: () => router.push("/spaces") };

  return (
    <aside className={styles.aside}>
      <Card padding="none" className={styles.panel}>
        <span className={page.eyebrow}>Đang online</span>
        <EmptyState
          illustration={<Icon icon={Users} size={24} />}
          message="Danh sách online sắp có"
          action={explore}
        />
      </Card>
      <Card padding="none" className={styles.panel}>
        <span className={page.eyebrow}>Sự kiện sắp tới</span>
        <EmptyState
          illustration={<Icon icon={CalendarDays} size={24} />}
          message="Lịch sự kiện sắp có"
          action={explore}
        />
      </Card>
    </aside>
  );
}
