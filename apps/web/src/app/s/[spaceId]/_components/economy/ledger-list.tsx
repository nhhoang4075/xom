import type { LedgerEntry } from "@xom/protocol";
import { EmptyState, Icon, List, ListRow } from "@xom/ui";
import { ScrollText } from "lucide-react";
import { XpIcon } from "#src/components/xp-icon.tsx";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { ledgerDeltaText, ledgerReasonLabel, signedAmount } from "#src/lib/economy/fund-display.ts";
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
  xp,
}: {
  entries: readonly LedgerEntry[];
  showActor: boolean;
  emptyMessage: string;
  xp?: ReadonlyMap<string, number>;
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
      {entries.map((entry) => {
        const earned = xp?.get(entry.ledgerEntryId);
        return (
          <ListRow
            key={entry.ledgerEntryId}
            title={ledgerReasonLabel(entry.reason)}
            description={describe(entry, showActor)}
            trailing={
              <span className={styles.amounts}>
                <span
                  className={styles.delta}
                  data-sign={entry.delta > 0 ? "gain" : "spend"}
                  role="img"
                  aria-label={ledgerDeltaText(entry.delta)}
                  title="Xu"
                >
                  {signedAmount(entry.delta)}
                  <XuCoin size={16} />
                </span>
                {earned === undefined ? null : (
                  <span
                    className={styles.xp}
                    role="img"
                    aria-label={`${signedAmount(earned)} điểm kinh nghiệm`}
                    title="Điểm kinh nghiệm"
                  >
                    {signedAmount(earned)}
                    <XpIcon size={16} />
                  </span>
                )}
              </span>
            }
          />
        );
      })}
    </List>
  );
}
