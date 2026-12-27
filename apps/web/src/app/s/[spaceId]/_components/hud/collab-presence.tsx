import { ProfilePhoto } from "@xom/ui";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { type CollabStatus, SAVE_LABELS, saveState } from "#src/lib/collab/collab-status.ts";
import styles from "./collab-presence.module.css";

interface Person {
  userId: string;
  name: string;
}

export function CollabPresence({
  user,
  people,
  status,
  viewOnly,
}: {
  user: Person;
  people: readonly Person[];
  status: CollabStatus;
  viewOnly: boolean;
}) {
  const phone = usePhone();
  const save = saveState(status);
  return (
    <>
      <span className={styles.people}>
        {[user, ...people.filter((person) => person.userId !== user.userId)].map((person) => (
          <ProfilePhoto key={person.userId} userId={person.userId} name={person.name} size={24} />
        ))}
      </span>
      {viewOnly ? <span className={styles.badge}>Chỉ xem</span> : null}
      {status.refusal ? null : (
        <span className={styles.status} role="status">
          {phone && save === "offline" ? "Ngoại tuyến" : SAVE_LABELS[save]}
        </span>
      )}
    </>
  );
}
