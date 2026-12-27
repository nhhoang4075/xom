"use client";

import { Card } from "@xom/ui";
import page from "#src/components/page.module.css";
import { OnlineFriends } from "./online-friends.tsx";
import styles from "./side-panels.module.css";
import { UpcomingEvents } from "./upcoming-events.tsx";

export function SidePanels({ userId }: { userId: string }) {
  return (
    <aside className={styles.aside}>
      <Card padding="none" className={styles.panel}>
        <span className={page.eyebrow}>Đang online</span>
        <OnlineFriends userId={userId} />
      </Card>
      <Card padding="none" className={styles.panel}>
        <span className={page.eyebrow}>Sự kiện sắp tới</span>
        <UpcomingEvents userId={userId} />
      </Card>
    </aside>
  );
}
