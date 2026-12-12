"use client";

import { Button, Icon } from "@xom/ui";
import type { WorldView } from "@xom/world-view";
import { Lock } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import type { WorldModel } from "#src/lib/world/model.ts";
import surface from "./hud/hud-surface.module.css";
import styles from "./locked-door-prompt.module.css";

const GAP_PX = 28;
const FEET_TO_CHEST_PX = 28;

export function LockedDoorPrompt({
  model,
  viewRef,
  onUnlock,
}: {
  model: WorldModel;
  viewRef: RefObject<WorldView | null>;
  onUnlock: () => void;
}) {
  const [near, setNear] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    let shown = false;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = Date.now();
      const next = model.lockedDoorNearSelf(now) !== null;
      if (next !== shown) {
        shown = next;
        setNear(next);
      }
      const view = viewRef.current;
      const rect = view?.viewRect();
      const self = model.self;
      const el = box.current;
      if (!view || !rect || !self || !el) return;
      const { x, y } = model.positionOf(self, now);
      const scale = view.canvas.clientWidth / rect.width;
      const sx = (x - rect.x) * scale;
      const sy = (y - rect.y) * scale - FEET_TO_CHEST_PX * scale;
      const flip = sx + GAP_PX + el.offsetWidth > view.canvas.clientWidth;
      const left = flip ? sx - GAP_PX * scale - el.offsetWidth : sx + GAP_PX * scale;
      el.style.transform = `translate(${Math.round(left)}px, ${Math.round(sy)}px) translateY(-50%)`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [model, viewRef]);

  return (
    <div className={styles.layer}>
      <div ref={box} className={styles.anchor} hidden={!near}>
        <div
          className={`${surface.surface} ${styles.card}`}
          role="status"
          aria-label="Phòng đang khoá. Mở khoá để ra."
        >
          <span className={styles.chip}>
            <Icon icon={Lock} size={16} />
          </span>
          <Button size="sm" shape="pill" variant="accent" onClick={onUnlock}>
            Mở khoá
          </Button>
        </div>
      </div>
    </div>
  );
}
