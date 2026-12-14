import { TABLE_TENNIS_WIDTH } from "@xom/protocol/realtime";
import {
  type ChangeEvent,
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

const KEY_STEP = 60;
const KEY_SPIN = 0.6;
const SWIPE_RISE_PX = 24;
const SWIPE_MAX_MS = 180;
const SWIPE_SPIN_PX = 80;
const TAP_SLOP_PX = 10;
const TAP_MAX_MS = 250;
const SWING_KEYS = new Set([" ", "ArrowUp", "w", "W"]);
export const TABLE_TENNIS_KEYS = "ArrowLeft ArrowRight A D Space ArrowUp W";

const clampX = (x: number) => Math.max(0, Math.min(TABLE_TENNIS_WIDTH, x));
const clampSpin = (spin: number) => Math.max(-1, Math.min(1, spin));

function directionOf(key: string): number {
  if (key === "ArrowLeft" || key === "a" || key === "A") return -1;
  if (key === "ArrowRight" || key === "d" || key === "D") return 1;
  return 0;
}

export function useTableTennisControls({
  active,
  initialX,
  canTapServe,
  onMove,
  onSwing,
}: {
  active: boolean;
  initialX: number;
  canTapServe: boolean;
  onMove: (x: number) => void;
  onSwing: (spin: number) => void;
}) {
  const [aim, setAim] = useState(initialX);
  const [dragging, setDragging] = useState(false);
  const target = useRef(initialX);
  const courtRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const controlRef = useRef<HTMLInputElement>(null);
  const onRail = useRef(false);
  const heldDirection = useRef(0);
  const gesture = useRef<{ x: number; y: number; at: number; swung: boolean } | null>(null);

  useEffect(() => {
    if (!active) {
      setDragging(false);
      return;
    }
    controlRef.current?.focus({ preventScroll: true });
  }, [active]);

  const moveTo = (x: number) => {
    const next = clampX(x);
    target.current = next;
    setAim(next);
    onMove(next);
  };

  const swing = useCallback(
    (spin: number) => {
      if (active) onSwing(clampSpin(spin));
    },
    [active, onSwing],
  );

  const moveToPointer = (event: PointerEvent<HTMLInputElement>) => {
    const area = (onRail.current ? railRef.current : courtRef.current) ?? event.currentTarget;
    const { left, width } = area.getBoundingClientRect();
    if (width > 0) moveTo(Math.round(((event.clientX - left) / width) * TABLE_TENNIS_WIDTH));
  };

  const trackSwipe = (event: PointerEvent<HTMLInputElement>) => {
    const start = gesture.current;
    if (!start || start.swung) return;
    const rise = event.clientY - start.y;
    if (rise <= -SWIPE_RISE_PX && event.timeStamp - start.at <= SWIPE_MAX_MS) {
      start.swung = true;
      swing((event.clientX - start.x) / SWIPE_SPIN_PX);
    }
  };

  const controlProps = {
    ref: controlRef,
    "aria-keyshortcuts": TABLE_TENNIS_KEYS,
    type: "range",
    min: 0,
    max: TABLE_TENNIS_WIDTH,
    step: 1,
    value: aim,
    disabled: !active,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      if (gesture.current) return;
      moveTo(event.currentTarget.valueAsNumber);
    },
    onPointerDown: (event: PointerEvent<HTMLInputElement>) => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {}
      gesture.current = { x: event.clientX, y: event.clientY, at: event.timeStamp, swung: false };
      onRail.current = event.clientY >= (railRef.current?.getBoundingClientRect().top ?? Infinity);
      setDragging(true);
      moveToPointer(event);
    },
    onPointerMove: (event: PointerEvent<HTMLInputElement>) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      moveToPointer(event);
      trackSwipe(event);
    },
    onPointerUp: (event: PointerEvent<HTMLInputElement>) => {
      const start = gesture.current;
      gesture.current = null;
      setDragging(false);
      if (!start || start.swung) return;
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved <= TAP_SLOP_PX && event.timeStamp - start.at <= TAP_MAX_MS && canTapServe) swing(0);
    },
    onPointerCancel: () => {
      gesture.current = null;
      setDragging(false);
    },
    onKeyUp: (event: KeyboardEvent<HTMLInputElement>) => {
      if (directionOf(event.key) === heldDirection.current) heldDirection.current = 0;
    },
    onBlur: () => {
      heldDirection.current = 0;
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (SWING_KEYS.has(event.key)) {
        event.preventDefault();
        if (!event.repeat) swing(heldDirection.current * KEY_SPIN);
        return;
      }
      const direction = directionOf(event.key);
      if (!direction) return;
      event.preventDefault();
      heldDirection.current = direction;
      moveTo(target.current + direction * KEY_STEP);
    },
  } as const;

  return { aim, target, dragging, courtRef, railRef, controlProps, swing };
}
