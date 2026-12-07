"use client";

import type { Me } from "@xom/protocol";
import { Button, Card, EmptyState, Field, Icon } from "@xom/ui";
import { House, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { Avatar } from "#src/components/avatar.tsx";
import { Soon } from "#src/components/soon.tsx";
import styles from "./feed.module.css";

export function Feed({ me }: { me: Me }) {
  const router = useRouter();

  return (
    <section className={styles.feed} aria-label="Bảng tin">
      <Card padding="md">
        <div className={styles.composer}>
          <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={32} />
          <Soon className={styles.inputSlot}>
            <Field
              className={styles.input}
              label="Bài đăng"
              hideLabel
              disabled
              placeholder="Bạn muốn chia sẻ gì với nhóm"
            />
          </Soon>
          <Soon>
            <button type="button" className={styles.upload} disabled aria-label="Tải ảnh lên">
              <Icon icon={Upload} size={16} />
            </button>
          </Soon>
          <Soon>
            <Button variant="primary" size="sm" disabled>
              Đăng
            </Button>
          </Soon>
        </div>
      </Card>
      <Card>
        <EmptyState
          illustration={<Icon icon={House} size={24} />}
          message="Theo dõi bạn bè hoặc một xóm để thấy bài ở đây"
          action={{ label: "Khám phá xóm", onClick: () => router.push("/spaces") }}
        />
      </Card>
    </section>
  );
}
