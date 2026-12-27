"use client";

import { Button, Card, Field, Icon } from "@xom/ui";
import { Copy, Link2 } from "lucide-react";
import { useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
import { Soon } from "#src/components/soon.tsx";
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
      setError(e instanceof ApiError ? e.message : "Không tạo được link mời");
    } finally {
      setBusy(false);
    }
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Đã sao chép link mời");
    } catch {
      toast.error("Không sao chép được");
    }
  }

  return (
    <>
      <Card className={styles.card}>
        <div className={styles.link}>
          <Field
            className={styles.field}
            label="Link mời"
            hint="Link có hiệu lực trong 7 ngày"
            placeholder="Chưa tạo link mời"
            readOnly
            value={url ?? ""}
            onFocus={(event) => event.target.select()}
          />
          <Button
            variant="accent"
            loading={busy}
            className={styles.action}
            onClick={() => void (url ? copy(url) : createLink())}
          >
            <Icon icon={url ? Copy : Link2} size={16} />
            {url ? "Sao chép" : "Tạo link mời"}
          </Button>
        </div>
        {error ? <FormError>{error}</FormError> : null}
        <hr className={styles.rule} />
        <Soon className={styles.field}>
          <Field
            className={styles.field}
            type="search"
            label="Mời theo tên người dùng"
            placeholder="@ten.nguoi.dung"
            disabled
          />
        </Soon>
      </Card>
      <div className={page.between}>
        <Button variant="ghost" disabled={busy} onClick={onDone}>
          Bỏ qua
        </Button>
        <Button variant="primary" disabled={busy} onClick={onDone}>
          Vào xóm
        </Button>
      </div>
    </>
  );
}
