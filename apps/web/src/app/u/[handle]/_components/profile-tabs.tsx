"use client";

import { EmptyState, Icon, Tabs } from "@xom/ui";
import { Backpack, House, Newspaper } from "lucide-react";
import styles from "./profile-tabs.module.css";

export function ProfileTabs() {
  return (
    <div className={styles.tabs}>
      <Tabs
        label="Nội dung hồ sơ"
        items={[
          {
            value: "posts",
            label: "Bài đăng",
            content: <EmptyState illustration={<Icon icon={Newspaper} size={24} />} message="Sắp có" />,
          },
          {
            value: "spaces",
            label: "Xóm",
            content: <EmptyState illustration={<Icon icon={House} size={24} />} message="Sắp có" />,
          },
          {
            value: "items",
            label: "Bộ sưu tập",
            content: <EmptyState illustration={<Icon icon={Backpack} size={24} />} message="Sắp có" />,
          },
        ]}
      />
    </div>
  );
}
