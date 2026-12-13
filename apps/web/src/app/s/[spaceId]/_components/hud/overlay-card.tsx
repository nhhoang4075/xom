import { Button, Icon } from "@xom/ui";
import { X } from "lucide-react";
import { type ReactNode, type TouchEventHandler, useEffect, useRef } from "react";
import styles from "./overlay-card.module.css";

export function OverlayCard({
  label,
  title,
  actions,
  onClose,
  onTouchStart,
  onTouchEnd,
  children,
}: {
  label: string;
  title: string;
  actions: ReactNode;
  onClose: () => void;
  onTouchStart?: TouchEventHandler<HTMLElement>;
  onTouchEnd?: TouchEventHandler<HTMLElement>;
  children: ReactNode;
}) {
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    cardRef.current?.focus();
  }, []);

  return (
    <section
      ref={cardRef}
      tabIndex={-1}
      className={styles.card}
      role="dialog"
      aria-label={label}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <header className={styles.top}>
        <h2 className={styles.title}>{title}</h2>
        {actions}
        <Button variant="icon" size="sm" aria-label="Đóng" shortcut="Esc" onClick={onClose}>
          <Icon icon={X} size={16} />
        </Button>
      </header>
      {children}
    </section>
  );
}
