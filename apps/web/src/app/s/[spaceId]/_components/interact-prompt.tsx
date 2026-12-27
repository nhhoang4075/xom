"use client";

import type { NearbyInteractable } from "@xom/core/sim";
import { Icon } from "@xom/ui";
import type { WorldView } from "@xom/world-view";
import { Archive, BookOpen, Camera, Coffee, Eye, Gamepad2, NotebookPen, Presentation } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { interactableLabel, WATCH_MATCH_LABEL } from "#src/lib/world/interactable-labels.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { recorderHintText } from "#src/lib/world/recorder-controls.ts";
import surface from "./hud/hud-surface.module.css";
import styles from "./interact-prompt.module.css";

const ICONS = {
  whiteboard: Presentation,
  note_board: NotebookPen,
  recorder: Camera,
  cabinet: Archive,
  shelf: BookOpen,
  table_tennis: Gamepad2,
  radio: Coffee,
};
const GAP_PX = 28;
const FEET_TO_CHEST_PX = 28;

const recorderStatusOf = (model: WorldModel, interactable: NearbyInteractable["interactable"]) => {
  if (interactable.function !== "recorder") return null;
  const spaceItemId = interactable.spaceItemId;
  return spaceItemId ? (model.recorders.get(spaceItemId)?.recording.status ?? null) : null;
};

const keysOf = (model: WorldModel, list: readonly NearbyInteractable[]) =>
  list
    .map(
      (n) =>
        `${n.interactable.interactableKey}:${recorderStatusOf(model, n.interactable) ?? ""}:${model.liveTables.has(n.interactable.interactableKey) ? "live" : ""}`,
    )
    .join("|");

export function InteractPrompt({
  model,
  viewRef,
  pendingRecorderSpaceItemIds,
  onInteract,
}: {
  model: WorldModel;
  viewRef: RefObject<WorldView | null>;
  pendingRecorderSpaceItemIds: ReadonlySet<string>;
  onInteract: (item: NearbyInteractable["interactable"]) => void;
}) {
  const [items, setItems] = useState<NearbyInteractable[]>([]);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    let shown = "";
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = Date.now();
      const list = model.nearbyInteractables(now);
      const key = keysOf(model, list);
      if (key !== shown) {
        shown = key;
        setItems(list);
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
      const flip = sx + GAP_PX * scale + el.offsetWidth > view.canvas.clientWidth;
      const left = flip ? sx - GAP_PX * scale - el.offsetWidth : sx + GAP_PX * scale;
      const xOnScreen = Math.max(0, Math.min(view.canvas.clientWidth - el.offsetWidth, left));
      const halfHeight = el.offsetHeight / 2;
      const yOnScreen = Math.max(halfHeight, Math.min(view.canvas.clientHeight - halfHeight, sy));
      el.style.transform = `translate(${Math.round(xOnScreen)}px, ${Math.round(yOnScreen)}px) translateY(-50%)`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [model, viewRef]);

  const visible = items.filter(({ interactable }) => recorderStatusOf(model, interactable) !== "recording");

  return (
    <div className={styles.layer}>
      <div ref={box} className={styles.anchor} hidden={visible.length === 0}>
        <nav className={`${surface.surface} ${styles.list}`} aria-label="Vật có thể tương tác">
          {visible.map(({ interactable }, index) => {
            const label = interactableLabel(
              interactable.function,
              interactable.interactableKey,
              model.liveTables,
            );
            const spaceItemId = interactable.spaceItemId;
            const recorderStatus =
              interactable.function === "recorder" && spaceItemId
                ? (model.recorders.get(spaceItemId)?.recording.status ?? null)
                : null;
            const hint = interactable.function === "recorder" ? recorderHintText(recorderStatus) : null;
            const disabled =
              interactable.function === "recorder" &&
              spaceItemId !== null &&
              spaceItemId !== undefined &&
              pendingRecorderSpaceItemIds.has(spaceItemId);
            return (
              <button
                key={interactable.interactableKey}
                type="button"
                className={styles.row}
                aria-label={`Tương tác: ${label}${hint ? `, ${hint}` : ""}`}
                disabled={disabled}
                data-interact-row=""
                data-first={index === 0 || undefined}
                data-table-tennis={interactable.function === "table_tennis" || undefined}
                onClick={() => onInteract(interactable)}
              >
                <kbd className={styles.key}>
                  {index === 0 ? <span className={styles.shortcut}>E</span> : null}
                  <span className={styles.itemIcon}>
                    <Icon icon={label === WATCH_MATCH_LABEL ? Eye : ICONS[interactable.function]} size={16} />
                  </span>
                </kbd>
                <span>{hint ?? label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
