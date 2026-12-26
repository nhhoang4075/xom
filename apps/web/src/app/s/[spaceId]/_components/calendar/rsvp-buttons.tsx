"use client";

import type { Meetup } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { Check, Clock, X } from "lucide-react";
import { useState } from "react";
import { useDelayedLoading } from "#src/hooks/use-delayed-loading.ts";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./calendar-view.module.css";

type Answer = NonNullable<Meetup["myRsvp"]>;

const ANSWERS: readonly { value: Answer; label: string; icon: typeof Check }[] = [
  { value: "yes", label: "Tham gia", icon: Check },
  { value: "maybe", label: "Có thể", icon: Clock },
  { value: "no", label: "Không", icon: X },
];

export function RsvpButtons({ meetup, onChange }: { meetup: Meetup; onChange: (meetup: Meetup) => void }) {
  const [busy, setBusy] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showLoading = useDelayedLoading(busy !== null);

  async function pick(answer: Answer) {
    if (busy !== null || meetup.myRsvp === answer) return;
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
        {ANSWERS.map(({ value, label, icon }) => (
          <Button
            key={value}
            size="md"
            data-answer={value}
            aria-label={label}
            title={label}
            aria-pressed={meetup.myRsvp === value}
            variant="secondary"
            loading={showLoading && busy === value}
            aria-disabled={busy !== null}
            onClick={() => void pick(value)}
          >
            <Icon icon={icon} size={20} />
          </Button>
        ))}
      </div>
      {error ? <p className={styles.error}>{error}</p> : null}
    </div>
  );
}
