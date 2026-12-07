"use client";

import { Button, Card, CardTray, EmptyState, Icon } from "@xom/ui";
import { Bell, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { Soon } from "#src/components/soon.tsx";
import { useRequireMe } from "#src/providers/auth.tsx";
import styles from "./page.module.css";

const FILTERS = ["Tất cả", "Nhắc đến", "Sự kiện", "Xóm"];

export default function NotificationsPage() {
  const me = useRequireMe();
  const router = useRouter();

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  return (
    <OutsideFrame>
      <main className={`${page.page} ${styles.narrow}`}>
        <div className={page.between}>
          <h1 className={page.title3xl}>Thông báo</h1>
          <Soon>
            <Button variant="ghost" size="sm" disabled>
              <Icon icon={Check} size={16} />
              Đánh dấu đã đọc hết
            </Button>
          </Soon>
        </div>
        <Soon className={styles.filters}>
          {FILTERS.map((filter, index) => (
            <button key={filter} type="button" className={styles.pill} data-on={index === 0} disabled>
              {filter}
            </button>
          ))}
        </Soon>
        <CardTray>
          <Card>
            <EmptyState
              illustration={<Icon icon={Bell} size={24} />}
              message="Bạn chưa có thông báo nào"
              action={{ label: "Đi tới Khám phá", onClick: () => router.push("/spaces") }}
            />
          </Card>
        </CardTray>
      </main>
    </OutsideFrame>
  );
}
