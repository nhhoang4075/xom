import { Card } from "@xom/ui";
import type { ReactNode } from "react";
import styles from "./centered-card.module.css";

export function CenteredCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className={styles.main}>
      <Card className={styles.card}>
        <h1 className={styles.title}>{title}</h1>
        {children}
      </Card>
    </main>
  );
}
