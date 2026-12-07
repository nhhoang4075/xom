"use client";

import { Button, Card, Field } from "@xom/ui";
import { useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./invite-step.module.css";

export function InviteStep({ spaceId, onDone }: { spaceId: string; onDone: () => void }) {
  const { toast } = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createLink() {
    setBusy(true);
    setError(null);
    try {
      setUrl((await api.createInvite(spaceId)).url);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không tạo được link mời.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Đã sao chép link mời");
    } catch {
      toast.error("Không sao chép được. Hãy chọn link và sao chép thủ công.");
    }
  }

  return (
    <Card className={styles.card}>
      {url ? (
        <div className={styles.link}>
          <Field
            className={styles.field}
            label="Link mời"
            readOnly
            value={url}
            onFocus={(event) => event.target.select()}
          />
          <Button onClick={() => void copy(url)}>Sao chép</Button>
        </div>
      ) : (
        <Button variant="primary" loading={busy} onClick={() => void createLink()}>
          Tạo link mời
        </Button>
      )}
      {error ? <FormError>{error}</FormError> : null}
      <div className={styles.actions}>
        <Button variant={url ? "primary" : "secondary"} disabled={busy} onClick={onDone}>
          {url ? "Vào xóm" : "Bỏ qua"}
        </Button>
      </div>
    </Card>
  );
}
