"use client";

import { Button, Card } from "@xom/ui";
import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "./hud-icons.tsx";
import { SpaceMenu } from "./space-menu.tsx";

export function SpaceCard({ spaceId, name }: { spaceId: string; name: string | undefined }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !rootRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function closeAndReturnFocus() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div className="hud-menu-anchor" ref={rootRef}>
      <Card padding="none" className="hud-card hud-space">
        <Button
          variant="ghost"
          size="sm"
          shape="pill"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={(e) => {
            trigger.current = e.currentTarget;
            setOpen((value) => !value);
          }}
        >
          <span className="hud-ellipsis" title={name}>
            {name ?? "…"}
          </span>
          <ChevronDownIcon />
        </Button>
      </Card>
      {open ? <SpaceMenu spaceId={spaceId} onClose={closeAndReturnFocus} /> : null}
    </div>
  );
}
