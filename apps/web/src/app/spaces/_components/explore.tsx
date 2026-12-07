"use client";

import { Card, CardTray, EmptyState, Field, Icon } from "@xom/ui";
import { ChevronDown, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import page from "#src/components/page.module.css";
import { Soon } from "#src/components/soon.tsx";
import styles from "./explore.module.css";

export function Explore() {
  const router = useRouter();

  return (
    <main className={page.page}>
      <div className={page.stack}>
        <p className={page.eyebrow}>Khám phá</p>
        <h1 className={page.title4xl}>Tìm một xóm để ghé thăm</h1>
      </div>
      <div className={styles.filters}>
        <Soon className={styles.search}>
          <Field
            className={styles.field}
            type="search"
            label="Tìm xóm"
            hideLabel
            disabled
            placeholder="Tìm theo tên hoặc mô tả xóm"
          />
        </Soon>
        <Soon>
          <button type="button" className={`${styles.chip} ${styles.on}`} disabled>
            Mẫu xóm: Tất cả
            <Icon icon={ChevronDown} size={16} />
          </button>
        </Soon>
        <Soon>
          <button type="button" className={styles.chip} disabled>
            Đông người
          </button>
        </Soon>
        <Soon>
          <button type="button" className={styles.chip} disabled>
            Có sự kiện tuần này
          </button>
        </Soon>
      </div>
      <CardTray>
        <Card>
          <EmptyState
            illustration={<Icon icon={Search} size={24} />}
            message="Danh sách xóm công khai sắp có"
            action={{ label: "Tạo xóm", onClick: () => router.push("/spaces/new") }}
          />
        </Card>
      </CardTray>
    </main>
  );
}
