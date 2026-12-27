"use client";

import { useQuery } from "@tanstack/react-query";
import { Dialog, Field, Icon } from "@xom/ui";
import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import bar from "./outside-bar.module.css";
import styles from "./quick-search.module.css";

const TYPING_PAUSE_MS = 400;

export function QuickSearch() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const close = () => {
    setOpen(false);
    setText("");
    setTerm("");
  };

  return (
    <div className={bar.searchSlot}>
      <button type="button" className={bar.search} onClick={() => setOpen(true)}>
        <Icon icon={Search} size={16} />
        Tìm…
        <kbd className={bar.kbd}>⌘K</kbd>
      </button>
      <Dialog title="Tìm kiếm" open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <Field
          type="search"
          label="Tìm người hoặc xóm"
          hideLabel
          placeholder="Tên, @handle hoặc tên xóm"
          autoComplete="off"
          maxLength={100}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {open && term ? <SearchResults term={term} onPick={close} /> : null}
      </Dialog>
    </div>
  );
}

function SearchResults({ term, onPick }: { term: string; onPick: () => void }) {
  const results = useQuery({ queryKey: ["search", term], queryFn: () => api.search(term), retry: false });
  if (results.isPending) return <p className={styles.note}>Đang tìm…</p>;
  if (results.isError)
    return (
      <p className={styles.note} role="alert">
        {results.error instanceof ApiError ? results.error.message : "Không tìm được, thử lại sau"}
      </p>
    );
  const rows = results.data.items.filter((item) => item.kind !== "post");
  if (rows.length === 0) return <p className={styles.note}>Không tìm thấy ai hay xóm nào khớp.</p>;
  return (
    <ul className={styles.list}>
      {rows.map((item) =>
        item.kind === "user" ? (
          <li key={item.user.userId}>
            <Link href={`/u/${item.user.handle}`} className={styles.row} onClick={onPick}>
              <Avatar
                userId={item.user.userId}
                displayName={item.user.displayName}
                photoKey={item.user.photoKey}
                size={32}
              />
              <span className={styles.name}>{item.user.displayName}</span>
              <span className={styles.meta}>@{item.user.handle}</span>
            </Link>
          </li>
        ) : (
          <li key={item.spaceId}>
            <Link href={`/s/${item.spaceId}`} className={styles.row} onClick={onPick}>
              <span className={styles.name}>{item.name}</span>
              <span className={styles.meta}>Xóm · {item.memberCount} thành viên</span>
            </Link>
          </li>
        ),
      )}
    </ul>
  );
}
