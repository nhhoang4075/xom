"use client";

import type { Meetup, MeetupRsvp } from "@xom/protocol";
import { Button } from "@xom/ui";
import { useState } from "react";
import styles from "#src/app/s/[spaceId]/meetups/page.module.css";
import { api } from "#src/lib/api/endpoints.ts";

type RsvpAnswer = MeetupRsvp["answer"];

const ANSWERS: { value: RsvpAnswer; label: string }[] = [
  { value: "yes", label: "Tham gia" },
  { value: "maybe", label: "Có thể" },
  { value: "no", label: "Không" },
];

export function RsvpControls({ meetup, onChange }: { meetup: Meetup; onChange: (updated: Meetup) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (meetup.cancelledAt) return null;

  async function pick(answer: RsvpAnswer) {
    setBusy(true);
    setError(null);
    try {
      onChange(await api.setRsvp(meetup.meetupId, answer));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không cập nhật được trả lời.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className={styles.rsvpRow}>
        {ANSWERS.map((a) => (
          <Button
            key={a.value}
            size="sm"
            variant={meetup.myRsvp === a.value ? "primary" : "ghost"}
            disabled={busy}
            onClick={() => void pick(a.value)}
          >
            {a.label} ({meetup.rsvpCounts[a.value]})
          </Button>
        ))}
      </div>
      {error && <p className={styles.error}>{error}</p>}
    </div>
  );
}
