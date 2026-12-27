"use client";

import { useQuery } from "@tanstack/react-query";
import { Dialog, Icon } from "@xom/ui";
import {
  ArrowDown,
  ArrowUp,
  Compass,
  CornerDownLeft,
  House,
  Newspaper,
  Search,
  SearchX,
  Settings,
  Shirt,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import bar from "./outside-bar.module.css";
import styles from "./quick-search.module.css";

const TYPING_PAUSE_MS = 400;
const filters = [
  { kind: undefined, label: "Tất cả", placeholder: "Tìm người hoặc xóm…" },
  { kind: "user", label: "Mọi người", placeholder: "Tìm theo tên hoặc @handle…" },
  { kind: "space", label: "Xóm", placeholder: "Tìm theo tên xóm…" },
] as const;

const shortcuts = [
  { href: "/home", name: "Bảng tin", icon: Newspaper },
  { href: "/spaces", name: "Khám phá xóm", icon: Compass },
  { href: "/me/look", name: "Diện mạo", icon: Shirt },
  { href: "/settings", name: "Cài đặt", icon: Settings },
];

export function QuickSearch() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<number>(0);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const current = filters[filter] ?? filters[0];
  const query = text.trim();
  const results = useQuery({
    queryKey: ["search", term, current.kind],
    queryFn: () => api.search(term, current.kind),
    enabled: open && !!term && term === query,
    retry: false,
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      setOpen(true);
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setTerm(query), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  function resetSelection() {
    setActive(0);
    if (viewport.current) viewport.current.scrollTop = 0;
  }
  function choose(index: number) {
    setFilter(index);
    resetSelection();
    input.current?.focus();
  }
  function close() {
    setOpen(false);
    setText("");
    setTerm("");
    setFilter(0);
    resetSelection();
  }

  const items = results.data?.items.filter((item) => item.kind !== "post") ?? [];
  const links = query
    ? items.map((item) =>
        item.kind === "user"
          ? {
              href: `/u/${item.user.handle}`,
              name: item.user.displayName,
              meta: `@${item.user.handle}`,
              icon: (
                <Avatar
                  userId={item.user.userId}
                  displayName={item.user.displayName}
                  photoKey={item.user.photoKey}
                  size={24}
                />
              ),
            }
          : {
              href: `/s/${item.spaceId}`,
              name: item.name,
              meta: `${item.memberCount} thành viên`,
              icon: (
                <span className={styles.house}>
                  <Icon icon={House} size={16} />
                </span>
              ),
            },
      )
    : shortcuts
        .filter((item) => !current.kind || (current.kind === "space" && item.href === "/spaces"))
        .map((item) => ({ ...item, meta: "", icon: <Icon icon={item.icon} size={20} /> }));
  const loading = !!query && (term !== query || results.isPending);
  const error = !!query && !loading && results.isError;
  const ready = !loading && !error && links.length > 0;

  return (
    <div className={bar.searchSlot}>
      <button type="button" className={bar.search} onClick={() => setOpen(true)}>
        <Icon icon={Search} size={16} />
        Tìm…<kbd className={bar.kbd}>⌘K</kbd>
      </button>
      <Dialog
        hideTitle
        contentClassName={styles.panel}
        size="wide"
        title="Tìm kiếm"
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
      >
        <input
          className={styles.search}
          ref={input}
          type="search"
          enterKeyHint="search"
          aria-label="Tìm người hoặc xóm"
          autoComplete="off"
          placeholder={current.placeholder}
          maxLength={100}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            resetSelection();
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Tab" && !event.shiftKey && event.altKey) return;
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              if (text || event.shiftKey) return;
              event.preventDefault();
              choose((filter + (event.key === "ArrowLeft" ? -1 : 1) + filters.length) % filters.length);
            }
            if (!ready) return;
            const rows = viewport.current?.querySelectorAll("a");
            if (event.key === "Enter") {
              event.preventDefault();
              rows?.[active]?.click();
            }
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            event.preventDefault();
            const index = (active + (event.key === "ArrowDown" ? 1 : -1) + links.length) % links.length;
            setActive(index);
            rows?.[index]?.scrollIntoView({ block: "nearest" });
          }}
        />
        <div className={styles.filters}>
          {filters.map((option, index) => (
            <button
              type="button"
              key={option.label}
              aria-pressed={filter === index}
              onClick={() => choose(index)}
            >
              {option.label}
            </button>
          ))}
          {text ? (
            <button
              type="button"
              className={styles.clear}
              aria-label="Xóa từ khóa"
              onClick={() => {
                setText("");
                setTerm("");
                resetSelection();
                input.current?.focus();
              }}
            >
              Xóa
            </button>
          ) : null}
        </div>
        <div ref={viewport} className={styles.viewport} aria-live="polite">
          {loading ? (
            <div className={styles.state}>Đang tìm…</div>
          ) : error ? (
            <div className={styles.state} role="alert">
              {results.error instanceof ApiError ? results.error.message : "Không thể tìm kiếm lúc này"}
              <button type="button" className="btn" onClick={() => void results.refetch()}>
                Thử lại
              </button>
            </div>
          ) : !links.length ? (
            <div className={styles.state}>
              <Icon icon={query ? SearchX : UserRound} size={24} />
              {query ? "Không có kết quả phù hợp" : "Nhập tên hoặc @handle để tìm một người."}
            </div>
          ) : (
            <>
              {!query && <h3>Truy cập nhanh</h3>}
              <ul>
                {links.map((item, index) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={close}
                      onPointerMove={() => setActive(index)}
                      onFocus={() => setActive(index)}
                      className={styles.row}
                      data-active={active === index}
                    >
                      <span className={styles.icon}>{item.icon}</span>
                      <span className={styles.name}>{item.name}</span>
                      <span className={styles.meta}>{item.meta}</span>
                      {active === index && (
                        <kbd>
                          <Icon icon={CornerDownLeft} size={16} />
                        </kbd>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className={styles.footer} aria-hidden="true">
          <span>
            Đóng <kbd>Esc</kbd>
          </span>
          <span>
            Di chuyển{" "}
            <kbd>
              <Icon icon={ArrowUp} size={16} />
            </kbd>
            <kbd>
              <Icon icon={ArrowDown} size={16} />
            </kbd>
          </span>
          <span>
            Mở{" "}
            <kbd>
              <Icon icon={CornerDownLeft} size={16} />
            </kbd>
          </span>
        </div>
      </Dialog>
    </div>
  );
}
