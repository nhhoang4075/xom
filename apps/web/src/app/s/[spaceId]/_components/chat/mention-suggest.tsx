import { Icon } from "@xom/ui";
import { Users } from "lucide-react";
import { Avatar } from "#src/components/avatar.tsx";
import type { MentionCandidate } from "#src/lib/chat/chat-list-types.ts";
import { MENTION_ALL_ID } from "#src/lib/chat/mention-text.ts";
import styles from "./mention-suggest.module.css";

export const mentionOptionId = (listId: string, index: number): string => `${listId}-option-${index}`;

export function MentionSuggest({
  id,
  candidates,
  activeIndex,
  onActiveChange,
  onPick,
}: {
  id: string;
  candidates: readonly MentionCandidate[];
  activeIndex: number;
  onActiveChange: (index: number) => void;
  onPick: (candidate: MentionCandidate) => void;
}) {
  return (
    <div className={styles.list} id={id} role="listbox" aria-label="Gợi ý người được nhắc">
      {candidates.length === 0 ? <p className={styles.none}>Không có ai trùng tên</p> : null}
      {candidates.map((candidate, index) => (
        <div
          key={candidate.userId}
          id={mentionOptionId(id, index)}
          role="option"
          aria-selected={index === activeIndex}
          tabIndex={-1}
          className={styles.option}
          data-active={index === activeIndex || undefined}
          onMouseDown={(event) => {
            event.preventDefault();
            onPick(candidate);
          }}
          onMouseEnter={() => onActiveChange(index)}
        >
          {candidate.userId === MENTION_ALL_ID ? (
            <span className={styles.allIcon}>
              <Icon icon={Users} size={16} />
            </span>
          ) : (
            <Avatar
              userId={candidate.userId}
              displayName={candidate.displayName}
              photoKey={candidate.photoKey ?? null}
              size={24}
            />
          )}
          <span className={styles.name}>{candidate.displayName}</span>
          {candidate.userId === MENTION_ALL_ID ? (
            <span className={styles.hint}>Báo cho mọi người</span>
          ) : null}
        </div>
      ))}
    </div>
  );
}
