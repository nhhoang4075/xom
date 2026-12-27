import { Button } from "@xom/ui";
import type { DmPage } from "#src/hooks/use-dm-threads.ts";
import styles from "./dm-load-status.module.css";

const errors = {
  threads: { first: "Không tải được danh sách hội thoại.", more: "Không tải thêm được hội thoại." },
  messages: { first: "Không tải được hội thoại.", more: "Không tải thêm được tin nhắn." },
};

export function DmLoadStatus({ page, target }: { page: DmPage; target: keyof typeof errors }) {
  if (page.status === "ready") return null;
  if (page.status === "loading") {
    return page.cursor ? null : (
      <p className={styles.status} role="status">
        Đang tải…
      </p>
    );
  }
  const retryInHistory = target === "messages" && page.cursor !== null;
  return (
    <div className={styles.status}>
      <span role="alert">{page.cursor ? errors[target].more : errors[target].first}</span>
      {!retryInHistory ? (
        <Button size="sm" onClick={page.load}>
          Thử lại
        </Button>
      ) : null}
    </div>
  );
}
