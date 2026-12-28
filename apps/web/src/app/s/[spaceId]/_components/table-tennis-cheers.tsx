import { TABLE_TENNIS_CHEER_MAX } from "@xom/protocol/realtime";
import { Button, Icon } from "@xom/ui";
import { ArrowUp } from "lucide-react";
import { type FormEvent, useState } from "react";
import { emoteImageUrl } from "#src/lib/world/emote-art.ts";
import styles from "./table-tennis-cheers.module.css";
import type { Cheer } from "./use-table-tennis-cheers.ts";

const SHOUTS = ["Cố lên!", "Hay quá!"];
const EMOTES = [
  { emoji: "🔥", art: "fire", label: "Bùng cháy" },
  { emoji: "🎉", art: "party", label: "Ăn mừng" },
  { emoji: "😂", art: "laugh", label: "Cười" },
];
const LANES = 5;
const TONES = 4;

function CheerText({ text }: { text: string }) {
  const emote = EMOTES.find((entry) => entry.emoji === text);
  if (!emote) return text;
  return <img src={emoteImageUrl(emote.art)} alt={emote.label} width={20} height={20} />;
}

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
          <span className={styles.shout}>
            <CheerText text={cheer.text} />
          </span>
        </p>
      ))}
    </div>
  );
}

export function TableTennisCheerTicker({ cheers }: { cheers: readonly Cheer[] }) {
  const latest = cheers.at(-1);
  return (
    <div className={styles.ticker} aria-live="polite">
      {latest ? (
        <span key={latest.id} className={styles.tick}>
          <span className={styles.sender}>{latest.name}</span>
          <span className={styles.message}>
            <CheerText text={latest.text} />
          </span>
        </span>
      ) : null}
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
        {EMOTES.map(({ emoji, label }) => (
          <Button
            key={emoji}
            size="sm"
            shape="pill"
            variant="secondary"
            aria-label={label}
            title={label}
            onClick={() => onCheer(emoji)}
          >
            <CheerText text={emoji} />
          </Button>
        ))}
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
        <Button
          type="submit"
          variant="primary"
          shape="pill"
          className={styles.send}
          aria-label="Gửi lời cổ vũ"
          disabled={!draft.trim()}
        >
          <Icon icon={ArrowUp} size={16} />
        </Button>
      </form>
    </div>
  );
}
