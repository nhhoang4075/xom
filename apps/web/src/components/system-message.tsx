import { Logo } from "@xom/ui";
import type { ReactNode } from "react";
import styles from "./system-message.module.css";

export function SystemMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className={styles.main}>
      <Logo size="lg" />
      <h1 className={styles.title}>{title}</h1>
      {children}
    </main>
  );
}
