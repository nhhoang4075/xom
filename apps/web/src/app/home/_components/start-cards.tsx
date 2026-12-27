import { Card, Icon } from "@xom/ui";
import { Compass, House } from "lucide-react";
import Link from "next/link";
import styles from "./start-cards.module.css";

export function StartCards() {
  return (
    <div className={styles.cards}>
      <Link href="/spaces/new" className={styles.link}>
        <Card padding="md" className={styles.card}>
          <Icon icon={House} size={24} />
          Tạo xóm đầu tiên
        </Card>
      </Link>
      <Link href="/spaces" className={styles.link}>
        <Card padding="md" className={styles.card}>
          <Icon icon={Compass} size={24} />
          Khám phá xóm
        </Card>
      </Link>
    </div>
  );
}
