import Link from "next/link";
import { sharedMeetupHref } from "#src/lib/calendar/meetup-route.ts";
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
          <span key={index}>
            {segment.text.split(/(\s+)/).map((part, position) => {
              const link =
                typeof window !== "undefined" ? sharedMeetupHref(part, window.location.origin) : null;
              return link ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: tokens are positional and never reordered
                <Link href={link} key={position}>
                  {part}
                </Link>
              ) : (
                part
              );
            })}
          </span>
        ),
      )}
    </>
  );
}
