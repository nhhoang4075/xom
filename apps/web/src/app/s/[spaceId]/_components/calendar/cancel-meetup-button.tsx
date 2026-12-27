"use client";

import type { Meetup } from "@xom/protocol";
import { ConfirmDialog } from "@xom/ui";
import { CalendarX2 } from "lucide-react";
import { useState } from "react";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import type { MeetupEditScope } from "#src/lib/calendar/meetup-changes.ts";
import styles from "./calendar-view.module.css";
import { MeetupScopeButton } from "./meetup-scope-button.tsx";

export function CancelMeetupButton({
  meetup,
  onConfirm,
}: {
  meetup: Pick<Meetup, "title" | "rrule">;
  onConfirm: (scope: MeetupEditScope) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<MeetupEditScope>("series");
  const [busy, setBusy] = useState(false);
  const showLoading = useDelayedLoading(busy);
  const repeating = meetup.rrule !== null;
  const target = !repeating ? "sự kiện" : scope === "occurrence" ? "lần này" : "cả chuỗi";
  const what = !repeating ? "" : scope === "occurrence" ? "Lần này của " : "Các lần chưa kết thúc của ";

  async function confirm() {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm(scope);
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <div className={styles.cancelIcon}>
      <MeetupScopeButton
        icon={CalendarX2}
        action="Huỷ"
        repeating={repeating}
        onSelect={(next) => {
          setScope(next);
          setOpen(true);
        }}
      />
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
        title={repeating ? `Huỷ ${target}?` : "Huỷ sự kiện này?"}
        description={`${what}"${meetup.title}" sẽ bị huỷ với mọi người.`}
        confirmLabel={`Huỷ ${target}`}
        cancelLabel="Để sau"
        tone="danger"
        loading={showLoading}
        onConfirm={() => void confirm()}
      />
    </div>
  );
}
