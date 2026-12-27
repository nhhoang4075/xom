"use client";

import { Icon } from "@xom/ui";
import { Vote } from "lucide-react";
import { useVotes } from "#src/hooks/use-votes.ts";
import styles from "./vote-button.module.css";

export function VoteButton({
  spaceId,
  member,
  onOpen,
}: {
  spaceId: string;
  member: boolean;
  onOpen: (button: HTMLElement) => void;
}) {
  const votes = useVotes(spaceId, member);
  const open = votes.data?.items.filter((vote) => vote.state === "open") ?? [];
  if (open.length === 0) return null;
  return (
    <button
      type="button"
      aria-label={`${open.length} bình chọn đang mở`}
      title="Bình chọn"
      className={styles.button}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <Icon icon={Vote} size={24} />
      <span className={styles.count}>{open.length}</span>
    </button>
  );
}
