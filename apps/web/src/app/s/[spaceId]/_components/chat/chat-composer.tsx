"use client";

import { MAX_CHAT_MENTIONS } from "@xom/protocol";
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
  value,
  onChange,
  onSubmit,
  placeholder,
  candidates = [],
  canMentionAll = false,
  disabled = false,
  image,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (mentions: readonly string[], mentionAll: boolean) => void;
  placeholder: string;
  candidates?: readonly MentionCandidate[];
  canMentionAll?: boolean;
  disabled?: boolean;
  image?:
    | {
        accept: string;
        hasImages: boolean;
        onSelect: (files: readonly File[]) => void;
        previews?: readonly { url: string; uploading: boolean; onRemove: () => void }[] | undefined;
      }
    | undefined;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const picked = useRef(new Map<string, string>());
  const pickedAll = useRef(false);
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
    onChange(event.target.value);
    setCaret(event.target.selectionStart);
    setActive(0);
    setDismissed(false);
  }

  function pick(candidate: MentionCandidate) {
    if (!mention) return;
    const next = insertMention(value, mention, caret, candidate.displayName);
    if (candidate.userId === MENTION_ALL_ID) pickedAll.current = true;
    else picked.current.set(candidate.userId, candidate.displayName);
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
    if (!canSend) return;
    const ids = [...picked.current]
      .filter(([, name]) => value.includes(`@${name}`))
      .map(([id]) => id)
      .slice(0, MAX_CHAT_MENTIONS);
    const all = pickedAll.current && value.includes(`@${MENTION_ALL_NAME}`);
    picked.current.clear();
    pickedAll.current = false;
    onSubmit(ids, all);
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    fire();
  }

  const canSend = (value.trim().length > 0 || image?.hasImages) && !disabled;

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
      {image?.previews?.length ? (
        <div className={styles.draft}>
          {image.previews.map((preview, index) => (
            <div className={styles.thumbBox} key={preview.url}>
              <div className={styles.thumb} data-uploading={preview.uploading || undefined}>
                <img src={preview.url} alt="Ảnh trong tin nhắn" />
                {preview.uploading ? (
                  <span className={styles.uploading} role="status" aria-label="Đang tải ảnh">
                    <Icon icon={Loader2} size={16} />
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                className={styles.removeDraft}
                aria-label={`Bỏ ảnh ${index + 1}`}
                disabled={preview.uploading}
                onClick={preview.onRemove}
              >
                <Icon icon={X} size={16} />
              </button>
            </div>
          ))}
          <span className={styles.imageCount}>{image.previews.length}/5</span>
        </div>
      ) : null}
      {image ? (
        <>
          <input
            type="file"
            accept={image.accept}
            multiple
            ref={fileRef}
            hidden
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              if (files.length) image.onSelect(files);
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
          {splitMentions(value, [
            ...picked.current.values(),
            ...(pickedAll.current ? [MENTION_ALL_NAME] : []),
          ]).map((segment, index) =>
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
            if (!image || disabled) return;
            const files = [...event.clipboardData.files].filter((entry) => entry.type.startsWith("image/"));
            if (!files.length) return;
            event.preventDefault();
            image.onSelect(files);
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
