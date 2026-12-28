"use client";

import type { Meetup } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { NotebookPen } from "lucide-react";
import { useMinutesNote } from "#src/hooks/use-minutes-note.ts";
import { meetupStatus } from "#src/lib/calendar/week.ts";
import styles from "./calendar-view.module.css";

export function MeetupMinutes({ meetup, onOpen }: { meetup: Meetup; onOpen: (noteId: string) => void }) {
  const noteId = useMinutesNote(meetup);
  const upcoming = meetup.createNotes && meetupStatus(meetup, Date.now()) === "upcoming";
  if (noteId === null && !upcoming) return null;

  return (
    <div className={styles.detailSection}>
      <span className={styles.section}>Biên bản</span>
      {noteId === null ? (
        <span className={styles.meta}>Mở khi sự kiện bắt đầu</span>
      ) : (
        <div>
          <Button size="sm" onClick={() => onOpen(noteId)}>
            <Icon icon={NotebookPen} size={16} />
            Mở biên bản
          </Button>
        </div>
      )}
    </div>
  );
}
