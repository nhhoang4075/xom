import { splitMentions } from "#src/lib/chat/mention-text.ts";
import styles from "./chat-message-list.module.css";

export function MessageText({ text, names }: { text: string; names: readonly string[] }) {
  return (
    <>
      {splitMentions(text, names).map((segment, index) =>
        segment.kind === "mention" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional and never reordered
          <span className={styles.mention} key={index}>
            {segment.text}
          </span>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional and never reordered
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}
