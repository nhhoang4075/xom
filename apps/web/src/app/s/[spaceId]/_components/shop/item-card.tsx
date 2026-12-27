import { Badge } from "@xom/ui";
import type { ReactNode } from "react";
import styles from "./item-card.module.css";
import { ItemPicture } from "./item-picture.tsx";

export function ItemGrid({ children }: { children: ReactNode }) {
  return <ul className={styles.grid}>{children}</ul>;
}

export function ItemCard({
  itemKey,
  name,
  count,
  children,
}: {
  itemKey: string;
  name: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <li className={styles.card}>
      <ItemPicture itemKey={itemKey} />
      <span className={styles.name}>{name}</span>
      {count === undefined ? null : <Badge variant="count" className={styles.count} count={count} />}
      {children}
    </li>
  );
}
