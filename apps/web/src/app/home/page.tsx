"use client";

import { Button, Dialog } from "@xom/ui";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import { Feed } from "./_components/feed.tsx";
import { FriendsEntry } from "./_components/friends-entry.tsx";
import { SidePanels } from "./_components/side-panels.tsx";
import { SpaceList } from "./_components/space-list.tsx";
import styles from "./page.module.css";

export default function HomePage() {
  const me = useRequireMe();
  const phone = usePhone();
  const router = useRouter();
  const needsOnboarding = me?.needsOnboarding ?? false;

  useEffect(() => {
    if (needsOnboarding) router.replace("/onboarding");
  }, [needsOnboarding, router]);

  if (!me || needsOnboarding) return <main className={page.loading}>Đang tải…</main>;

  return (
    <OutsideFrame>
      <main className={page.page}>
        <div className={styles.columns}>
          {phone ? (
            <Dialog
              title="Xóm của tôi"
              placement="left"
              trigger={<Button className={styles.drawerTrigger}>Xóm của tôi</Button>}
            >
              <SpaceList userId={me.userId} heading={false} />
              <FriendsEntry userId={me.userId} />
            </Dialog>
          ) : (
            <div className={styles.left}>
              <SpaceList userId={me.userId} />
              <FriendsEntry userId={me.userId} />
            </div>
          )}
          <Feed me={me} />
          <SidePanels userId={me.userId} />
        </div>
      </main>
    </OutsideFrame>
  );
}
