"use client";

import { Button, ConfirmDialog } from "@xom/ui";
import { useState } from "react";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import styles from "./calendar-view.module.css";

export function CancelMeetupButton({ title, onConfirm }: { title: string; onConfirm: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const showLoading = useDelayedLoading(busy);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <div className={styles.actions}>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Huỷ sự kiện
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
        title="Huỷ sự kiện này?"
        description={`"${title}" sẽ bị huỷ với mọi người.`}
        confirmLabel="Huỷ sự kiện"
        cancelLabel="Để sau"
        tone="danger"
        loading={showLoading}
        onConfirm={() => void confirm()}
      />
    </div>
  );
}
