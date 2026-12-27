"use client";

import { Button } from "@xom/ui";
import { FormError } from "#src/components/form-message.tsx";
import styles from "./retry-notice.module.css";

export function RetryNotice({
  message,
  loading = false,
  onRetry,
}: {
  message: string;
  loading?: boolean;
  onRetry: () => void;
}) {
  return (
    <div className={styles.notice}>
      <FormError>{message}</FormError>
      <Button loading={loading} onClick={onRetry}>
        Thử lại
      </Button>
    </div>
  );
}
