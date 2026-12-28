import { TABLE_TENNIS_CHEER_MAX } from "@xom/protocol/realtime";
import { Button, Icon } from "@xom/ui";
import { SendHorizontal } from "lucide-react";
import { type FormEvent, useState } from "react";
import styles from "./table-tennis-cheers.module.css";
import type { Cheer } from "./use-table-tennis-cheers.ts";

const SHOUTS = ["Cố lên!", "Hay quá!", "Ôi trời!", "👏👏👏", "🔥🔥🔥"];
const LANES = 5;
const TONES = 4;

export function TableTennisCheers({ cheers }: { cheers: readonly Cheer[] }) {
  return (
    <div className={styles.crowd} aria-live="polite">
      {cheers.map((cheer) => (
        <p
          key={cheer.id}
          className={styles.cheer}
          data-lane={(cheer.id * 3) % LANES}
          data-tone={cheer.id % TONES}
        >
          <span className={styles.who}>{cheer.name}</span>
          <span className={styles.shout}>{cheer.text}</span>
        </p>
      ))}
    </div>
  );
}

export function TableTennisCheerBar({ onCheer }: { onCheer: (text: string) => void }) {
  const [draft, setDraft] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onCheer(text);
    setDraft("");
  }

  return (
    <div className={styles.bar}>
      <div className={styles.shouts}>
        {SHOUTS.map((shout) => (
          <Button key={shout} size="sm" shape="pill" variant="secondary" onClick={() => onCheer(shout)}>
            {shout}
          </Button>
        ))}
      </div>
      <form className={styles.form} onSubmit={submit}>
        <input
          className={styles.input}
          aria-label="Lời cổ vũ"
          placeholder="Hò reo gì đó…"
          maxLength={TABLE_TENNIS_CHEER_MAX}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" variant="icon" aria-label="Gửi lời cổ vũ" disabled={!draft.trim()}>
          <Icon icon={SendHorizontal} />
        </Button>
      </form>
    </div>
  );
}
