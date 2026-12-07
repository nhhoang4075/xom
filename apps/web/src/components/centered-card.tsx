import { Card } from "@xom/ui";
import type { ReactNode } from "react";
import styles from "./centered-card.module.css";

export function CenteredCard({
  children,
  width = "auth",
}: {
  children: ReactNode;
  width?: "auth" | "invite";
}) {
  return (
    <main className={styles.main} data-width={width}>
      <Card className={styles.card}>{children}</Card>
    </main>
  );
}
