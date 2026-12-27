"use client";

import { CHAT_IMAGE_CONTENT_TYPES, MAX_CHAT_MENTIONS } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { CornerDownLeft, Loader2, Paperclip, X } from "lucide-react";
import {
  type ChangeEvent,
  type KeyboardEvent,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { ChatDraft } from "#src/hooks/use-chat-draft.ts";
import type { MentionCandidate } from "#src/lib/chat/chat-list-types.ts";
import {
  activeMention,
  filterMentions,
  insertMention,
  MENTION_ALL_ID,
  MENTION_ALL_NAME,
  splitMentions,
} from "#src/lib/chat/mention-text.ts";
import styles from "./chat-composer.module.css";
import { MentionSuggest, mentionOptionId } from "./mention-suggest.tsx";

export function ChatComposer({
  draft,
  attachmentsEnabled,
  onSubmit,
  placeholder,
  candidates = [],
  canMentionAll = false,
  disabled = false,
}: {
  draft: ChatDraft;
  attachmentsEnabled: boolean;
  onSubmit: (mentions: readonly string[], mentionAll: boolean) => void;
  placeholder: string;
  candidates?: readonly MentionCandidate[];
  canMentionAll?: boolean;
  disabled?: boolean;
}) {
  const { text: value, mentions: picked, files, previews, setText } = draft;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const mirrorRef = useRef<HTMLDivElement>(null);

  const pool = canMentionAll
    ? [{ userId: MENTION_ALL_ID, displayName: MENTION_ALL_NAME }, ...candidates]
    : candidates;
  const mention =
    pool.length > 0 && !dismissed
      ? activeMention(
          value,
          caret,
          pool.map((candidate) => candidate.displayName),
        )
      : null;
  const options = mention ? filterMentions(pool, mention.query) : [];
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
    setText(event.target.value);
    setCaret(event.target.selectionStart);
    setActive(0);
    setDismissed(false);
  }

  function pick(candidate: MentionCandidate) {
    if (!mention) return;
    const next = insertMention(value, mention, caret, candidate.displayName);
    setDismissed(true);
    setText(next.text, new Map(picked).set(candidate.userId, candidate.displayName));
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
    if (!canSend) return;
    const ids = [...picked]
      .filter(([id, name]) => id !== MENTION_ALL_ID && value.includes(`@${name}`))
      .map(([id]) => id)
      .slice(0, MAX_CHAT_MENTIONS);
    const all = canMentionAll && picked.has(MENTION_ALL_ID) && value.includes(`@${MENTION_ALL_NAME}`);
    onSubmit(ids, all);
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    fire();
  }

  const canSend = !disabled && (files.length ? attachmentsEnabled : value.trim().length > 0);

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
      {previews.length ? (
        <div className={styles.draft}>
          {previews.map((url, index) => (
            <div className={styles.thumbBox} key={url}>
              <div className={styles.thumb} data-uploading={disabled || undefined}>
                <img src={url} alt="Ảnh trong tin nhắn" />
                {disabled ? (
                  <span className={styles.uploading} role="status" aria-label="Đang tải ảnh">
                    <Icon icon={Loader2} size={16} />
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                className={styles.removeDraft}
                aria-label={`Bỏ ảnh ${index + 1}`}
                disabled={disabled}
                onClick={() => {
                  const file = files[index];
                  if (file) draft.removeImage(file);
                }}
              >
                <Icon icon={X} size={16} />
              </button>
            </div>
          ))}
          <span className={styles.imageCount}>{previews.length}/5</span>
        </div>
      ) : null}
      {attachmentsEnabled ? (
        <>
          <input
            type="file"
            accept={CHAT_IMAGE_CONTENT_TYPES.join(",")}
            multiple
            ref={fileRef}
            hidden
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              if (!disabled && files.length) draft.selectImages(files);
              event.currentTarget.value = "";
            }}
          />
          <Button
            type="button"
            variant="icon"
            size="sm"
            aria-label="Chọn ảnh"
            tooltip="Chọn ảnh"
            disabled={disabled}
            onClick={() => fileRef.current?.click()}
          >
            <Icon icon={Paperclip} />
          </Button>
        </>
      ) : null}
      <div className={styles.field}>
        <div ref={mirrorRef} className={styles.mirror} aria-hidden="true">
          {splitMentions(value, [...picked.values()]).map((segment, index) =>
            segment.kind === "mention" ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: segments have no identity
              <mark key={index} className={styles.mark}>
                {segment.text}
              </mark>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: segments have no identity
              <span key={index}>{segment.text}</span>
            ),
          )}
          {"\n"}
        </div>
        <textarea
          ref={inputRef}
          className={styles.input}
          aria-label="Tin nhắn"
          aria-autocomplete={pool.length > 0 ? "list" : undefined}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && options.length > 0 ? mentionOptionId(listId, active) : undefined}
          rows={1}
          value={value}
          maxLength={2000}
          disabled={disabled}
          placeholder={placeholder}
          onChange={handleChange}
          onKeyDown={onKeyDown}
          onPaste={(event) => {
            if (!attachmentsEnabled || disabled) return;
            const files = [...event.clipboardData.files].filter((entry) => entry.type.startsWith("image/"));
            if (!files.length) return;
            event.preventDefault();
            draft.selectImages(files);
          }}
          onKeyUp={track}
          onClick={track}
          onSelect={track}
          onScroll={(event) => {
            if (mirrorRef.current) mirrorRef.current.scrollTop = event.currentTarget.scrollTop;
          }}
        />
      </div>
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
