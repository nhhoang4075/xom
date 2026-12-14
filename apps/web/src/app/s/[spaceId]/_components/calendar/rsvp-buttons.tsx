"use client";

import type { Meetup } from "@xom/protocol";
import { Button } from "@xom/ui";
import { useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./calendar-view.module.css";

type Answer = NonNullable<Meetup["myRsvp"]>;

const ANSWERS: readonly { value: Answer; label: string }[] = [
  { value: "yes", label: "Tham gia" },
  { value: "maybe", label: "Có thể" },
  { value: "no", label: "Không" },
];

export function RsvpButtons({ meetup, onChange }: { meetup: Meetup; onChange: (meetup: Meetup) => void }) {
  const [busy, setBusy] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(answer: Answer) {
    setBusy(answer);
    setError(null);
    try {
      onChange(await api.setRsvp(meetup.meetupId, answer));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không cập nhật được trả lời.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className={styles.answers}>
        {ANSWERS.map(({ value, label }) => (
          <Button
            key={value}
            size="sm"
            variant={meetup.myRsvp === value ? "primary" : "secondary"}
            loading={busy === value}
            disabled={busy !== null}
            onClick={() => void pick(value)}
          >
            {label} · {meetup.rsvpCounts[value]}
          </Button>
        ))}
      </div>
      {error ? <p className={styles.error}>{error}</p> : null}
    </div>
  );
}
