"use client";

import { useRouter } from "next/navigation";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import { useRequireMe } from "#src/providers/auth.tsx";
import { InviteEntry } from "./_components/invite-entry.tsx";
import { MySpaces } from "./_components/my-spaces.tsx";
import styles from "./page.module.css";

export default function HomePage() {
  const me = useRequireMe();
  const router = useRouter();

  if (!me) return <main className={styles.loading}>Đang tải…</main>;

  return (
    <OutsideFrame>
      <main className={styles.main}>
        <MySpaces userId={me.userId} onCreate={() => router.push("/spaces/new")} />
        <InviteEntry />
      </main>
    </OutsideFrame>
  );
}
