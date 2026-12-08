"use client";

import { Button, Dialog, Field } from "@xom/ui";
import { useEffect, useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import { api } from "#src/lib/api/endpoints.ts";

export function InviteDialog({
  spaceId,
  open,
  onOpenChange,
}: {
  spaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  async function create() {
    setFailed(false);
    setCreating(true);
    try {
      setUrl((await api.createInvite(spaceId)).url);
    } catch {
      setFailed(true);
    } finally {
      setCreating(false);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: create a link once each time the dialog opens
  useEffect(() => {
    if (!open) return;
    setUrl(null);
    setCopied(false);
    void create();
  }, [open]);

  return (
    <Dialog
      title="Mời vào xóm"
      open={open}
      onOpenChange={onOpenChange}
      actions={
        url ? (
          <Button
            variant="primary"
            onClick={() => {
              void navigator.clipboard.writeText(url).then(() => setCopied(true));
            }}
          >
            {copied ? "Đã chép" : "Chép liên kết"}
          </Button>
        ) : failed ? (
          <Button onClick={() => void create()}>Thử lại</Button>
        ) : null
      }
    >
      {url ? (
        <Field
          label="Liên kết lời mời"
          readOnly
          autoFocus
          value={url}
          onFocus={(e) => e.currentTarget.select()}
        />
      ) : failed ? (
        <FormError>Không tạo được lời mời.</FormError>
      ) : creating ? (
        <p>Đang tạo lời mời…</p>
      ) : null}
    </Dialog>
  );
}
