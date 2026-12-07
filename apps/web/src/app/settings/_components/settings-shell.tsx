"use client";

import type { ReactNode } from "react";
import page from "#src/components/page.module.css";
import { useRequireMe } from "#src/providers/auth.tsx";
import { SettingsNav } from "./settings-nav.tsx";
import styles from "./settings-shell.module.css";

export function SettingsShell({ children }: { children: ReactNode }) {
  const me = useRequireMe();

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  return (
    <main className={page.page}>
      <h1 className={page.title3xl}>Cài đặt</h1>
      <div className={styles.layout}>
        <SettingsNav />
        <div className={styles.content}>{children}</div>
      </div>
    </main>
  );
}
