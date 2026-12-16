import type { LedgerEntry } from "@xom/protocol";
import { EmptyState, Icon, List, ListRow } from "@xom/ui";
import { ScrollText } from "lucide-react";
import { ledgerDeltaText, ledgerReasonLabel } from "#src/lib/economy/fund-display.ts";
import { formatNotificationTime } from "#src/lib/notifications/notification-display.ts";
import styles from "./economy-panel.module.css";

function describe(entry: LedgerEntry, showActor: boolean): string {
  const time = formatNotificationTime(Date.parse(entry.createdAt));
  return showActor && entry.actor ? `${entry.actor.displayName} · ${time}` : time;
}

export function LedgerList({
  entries,
  showActor,
  emptyMessage,
}: {
  entries: readonly LedgerEntry[];
  showActor: boolean;
  emptyMessage: string;
}) {
  if (entries.length === 0) {
    return (
      <div className={styles.empty}>
        <EmptyState illustration={<Icon icon={ScrollText} />} message={emptyMessage} />
      </div>
    );
  }
  return (
    <List className={styles.list}>
      {entries.map((entry) => (
        <ListRow
          key={entry.ledgerEntryId}
          title={ledgerReasonLabel(entry.reason)}
          description={describe(entry, showActor)}
          trailing={
            <span className={styles.delta} data-sign={entry.delta > 0 ? "gain" : "spend"}>
              {ledgerDeltaText(entry.delta)}
            </span>
          }
        />
      ))}
    </List>
  );
}
