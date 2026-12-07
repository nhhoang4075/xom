"use client";

import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { useRequireMe } from "#src/providers/auth.tsx";
import { Feed } from "./_components/feed.tsx";
import { InviteEntry } from "./_components/invite-entry.tsx";
import { SidePanels } from "./_components/side-panels.tsx";
import { SpaceList } from "./_components/space-list.tsx";
import styles from "./page.module.css";

export default function HomePage() {
  const me = useRequireMe();

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  return (
    <OutsideFrame>
      <main className={page.page}>
        <div className={styles.columns}>
          <div className={styles.left}>
            <SpaceList userId={me.userId} />
            <InviteEntry />
          </div>
          <Feed me={me} />
          <SidePanels />
        </div>
      </main>
    </OutsideFrame>
  );
}
