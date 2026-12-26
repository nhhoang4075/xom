import type { MeetupRsvp } from "@xom/protocol";
import { Avatar } from "#src/components/avatar.tsx";
import { ANSWER_LABELS } from "#src/lib/calendar/labels.ts";
import styles from "./calendar-view.module.css";

export function MeetupReplies({ rsvps }: { rsvps: readonly MeetupRsvp[] }) {
  if (rsvps.length === 0) return null;
  return (
    <div className={styles.detailSection}>
      <span className={styles.section}>Người đã trả lời · {rsvps.length}</span>
      <ul className={styles.people}>
        {rsvps.map((rsvp) => (
          <li key={rsvp.user.userId} className={styles.person}>
            <Avatar
              userId={rsvp.user.userId}
              photoKey={rsvp.user.photoKey}
              displayName={rsvp.user.displayName}
              size={24}
            />
            <span className={styles.personName}>{rsvp.user.displayName}</span>
            <span className={styles.reply} data-answer={rsvp.answer}>
              {ANSWER_LABELS[rsvp.answer]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
