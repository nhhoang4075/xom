"use client";

import { MAX_CHAT_MENTIONS } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { CornerDownLeft } from "lucide-react";
import {
  type ChangeEvent,
  type KeyboardEvent,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { MentionCandidate } from "#src/lib/chat/chat-list-types.ts";
import { activeMention, filterMentions, insertMention } from "#src/lib/chat/mention-text.ts";
import styles from "./chat-composer.module.css";
import { MentionSuggest, mentionOptionId } from "./mention-suggest.tsx";

export function ChatComposer({
  value,
  onChange,
  onSubmit,
  placeholder,
  candidates = [],
  disabled = false,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (mentions: readonly string[]) => void;
  placeholder: string;
  candidates?: readonly MentionCandidate[];
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const picked = useRef(new Map<string, string>());

  const mention = candidates.length > 0 && !dismissed ? activeMention(value, caret) : null;
  const options = mention ? filterMentions(candidates, mention.query) : [];
  const open = mention !== null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: resize the composer when the text changes
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  }, [value]);

  function track(event: { currentTarget: HTMLTextAreaElement }) {
    setCaret(event.currentTarget.selectionStart);
  }

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    onChange(event.target.value);
    setCaret(event.target.selectionStart);
    setActive(0);
    setDismissed(false);
  }

  function pick(candidate: MentionCandidate) {
    if (!mention) return;
    const next = insertMention(value, mention, caret, candidate.displayName);
    picked.current.set(candidate.userId, candidate.displayName);
    setDismissed(true);
    onChange(next.text);
    setCaret(next.caret);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(next.caret, next.caret);
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if (open && options.length > 0) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : options.length - 1;
        setActive((current) => (current + step) % options.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        const chosen = options[active] ?? options[0];
        if (chosen) pick(chosen);
        return;
      }
    }
    if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
      return;
    }
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    fire();
  }

  function fire() {
    const ids = [...picked.current]
      .filter(([, name]) => value.includes(`@${name}`))
      .map(([id]) => id)
      .slice(0, MAX_CHAT_MENTIONS);
    picked.current.clear();
    onSubmit(ids);
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    fire();
  }

  const canSend = value.trim().length > 0 && !disabled;

  return (
    <form className={styles.form} onSubmit={submit}>
      {open ? (
        <MentionSuggest
          id={listId}
          candidates={options}
          activeIndex={active}
          onActiveChange={setActive}
          onPick={pick}
        />
      ) : null}
      <textarea
        ref={inputRef}
        className={styles.input}
        aria-label="Tin nhắn"
        aria-autocomplete={candidates.length > 0 ? "list" : undefined}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && options.length > 0 ? mentionOptionId(listId, active) : undefined}
        rows={1}
        value={value}
        maxLength={2000}
        disabled={disabled}
        placeholder={placeholder}
        onChange={handleChange}
        onKeyDown={onKeyDown}
        onKeyUp={track}
        onClick={track}
        onSelect={track}
      />
      <Button
        type="submit"
        variant="icon"
        size="sm"
        aria-label="Gửi"
        tooltip="Gửi"
        shortcut="Enter"
        disabled={!canSend}
        className={styles.send}
        data-ready={canSend || undefined}
      >
        <Icon icon={CornerDownLeft} />
      </Button>
    </form>
  );
}
