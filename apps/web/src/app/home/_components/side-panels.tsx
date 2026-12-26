"use client";

import { Card, EmptyState, Icon } from "@xom/ui";
import { Users } from "lucide-react";
import { useRouter } from "next/navigation";
import page from "#src/components/page.module.css";
import styles from "./side-panels.module.css";
import { UpcomingEvents } from "./upcoming-events.tsx";

export function SidePanels({ userId }: { userId: string }) {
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
        <UpcomingEvents userId={userId} />
      </Card>
    </aside>
  );
}
