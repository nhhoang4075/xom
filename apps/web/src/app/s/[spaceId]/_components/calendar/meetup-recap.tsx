"use client";

import { useQuery } from "@tanstack/react-query";
import { meetupOccurrenceId } from "@xom/core/rules/meetup-minutes";
import type { Me, Meetup, RecapSource } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { FileText } from "lucide-react";
import { useState } from "react";
import { RecapDialog } from "#src/app/home/_components/recap-dialog.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { meetupStatus } from "#src/lib/calendar/week.ts";
import { recapDraftKey } from "#src/lib/recap.ts";
import styles from "./calendar-view.module.css";

export function MeetupRecap({ meetup, me }: { meetup: Meetup; me: Me }) {
  const [open, setOpen] = useState(false);
  const source: RecapSource = {
    kind: "meetup",
    id: meetupOccurrenceId(meetup.meetupId, meetup.occurrence),
  };
  const draft = useQuery({
    queryKey: recapDraftKey(me.userId, source),
    queryFn: () => api.recapDraft(source),
    enabled: meetup.reserveZone && meetupStatus(meetup, Date.now()) === "ended",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  if (!draft.data) return null;

  return (
    <div className={styles.detailSection}>
      <span className={styles.section}>Bản tóm tắt</span>
      <div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Icon icon={FileText} size={16} />
          {draft.data.postedPostId ? "Xem bài tóm tắt" : "Viết bản tóm tắt"}
        </Button>
      </div>
      {open ? <RecapDialog source={source} me={me} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
