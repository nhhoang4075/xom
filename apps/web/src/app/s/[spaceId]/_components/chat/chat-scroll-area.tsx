import { Button, Icon } from "@xom/ui";
import { ArrowDown } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import styles from "./chat-message-list.module.css";

const NEAR_BOTTOM_PX = 24;

function relativeTop(element: Element, list: Element) {
  return element.getBoundingClientRect().top - list.getBoundingClientRect().top;
}

export function ChatScrollArea({
  children,
  loading,
  loadOlder,
  loadFailed,
}: {
  children: ReactNode;
  loading: boolean;
  loadOlder?: (() => void) | undefined;
  loadFailed?: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ bubble: Element; top: number } | null>(null);
  const [reading, setReading] = useState(false);

  function readOlder() {
    const viewport = list.current;
    const bubble = rows.current?.querySelector("[data-chat-bubble]");
    if (viewport && bubble) anchor.current = { bubble, top: relativeTop(bubble, viewport) };
    loadOlder?.();
  }

  function trackPosition() {
    const viewport = list.current;
    if (!viewport) return;
    if (anchor.current) anchor.current.top = relativeTop(anchor.current.bubble, viewport);
    setReading(viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight > NEAR_BOTTOM_PX);
  }

  function latest() {
    anchor.current = null;
    setReading(false);
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }

  useLayoutEffect(() => {
    const viewport = list.current;
    const saved = anchor.current;
    if (loading || !viewport || !saved) return;
    anchor.current = null;
    if (viewport.contains(saved.bubble)) {
      viewport.scrollTop += relativeTop(saved.bubble, viewport) - saved.top;
      trackPosition();
    }
  });

  useLayoutEffect(() => {
    const viewport = list.current;
    const content = rows.current;
    if (!viewport || !content || reading) return;
    function follow() {
      if (viewport && !anchor.current) viewport.scrollTop = viewport.scrollHeight;
    }
    follow();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(follow);
    observer.observe(viewport);
    observer.observe(content);
    return () => observer.disconnect();
  }, [reading]);

  return (
    <div className={styles.viewport}>
      <div ref={list} className={styles.list} data-testid="messages" onScroll={trackPosition}>
        {loadOlder ? (
          <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={readOlder}>
            {loading ? "Đang tải…" : loadFailed ? "Thử lại" : "Tải thêm tin cũ"}
          </Button>
        ) : null}
        <div ref={rows} className={styles.rows}>
          {children}
        </div>
      </div>
      {reading ? (
        <Button
          className={styles.latest}
          variant="icon"
          size="sm"
          shape="pill"
          aria-label="Đến tin nhắn mới nhất"
          onClick={latest}
        >
          <Icon icon={ArrowDown} size={16} />
        </Button>
      ) : null}
    </div>
  );
}
