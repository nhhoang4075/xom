"use client";

import { Button, Card, Field } from "@xom/ui";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useCollisionDebug } from "#src/hooks/use-collision-debug.ts";
import { api } from "#src/lib/api/endpoints.ts";

export function SpaceMenu({ spaceId, onClose }: { spaceId: string; onClose: () => void }) {
  const router = useRouter();
  const collisionDebug = useCollisionDebug();
  const menuRef = useRef<HTMLDivElement>(null);
  const [creating, setCreating] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, []);

  async function createInvite() {
    setError(null);
    setCreating(true);
    try {
      setInviteUrl((await api.createInvite(spaceId)).url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được lời mời.");
    } finally {
      setCreating(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const active = document.activeElement;
    const at = active instanceof HTMLElement ? items.indexOf(active) : -1;
    if (at < 0) return;
    e.preventDefault();
    const step = e.key === "ArrowDown" ? 1 : -1;
    items[(at + step + items.length) % items.length]?.focus();
  }

  return (
    <Card padding="none" className="hud-card hud-menu">
      <div className="hud-menu-list" role="menu" aria-label="Menu xóm" onKeyDown={onKeyDown} ref={menuRef}>
        <Button variant="ghost" size="sm" role="menuitem" loading={creating} onClick={createInvite}>
          Tạo lời mời
        </Button>
        {inviteUrl ? (
          <Field
            label="Link lời mời"
            hideLabel
            readOnly
            value={inviteUrl}
            onFocus={(e) => e.currentTarget.select()}
          />
        ) : null}
        {error ? (
          <p className="hud-menu-error" role="alert">
            {error}
          </p>
        ) : null}
        {collisionDebug.available ? (
          <Button
            variant="ghost"
            size="sm"
            role="menuitem"
            onClick={() => {
              collisionDebug.toggle();
              onClose();
            }}
          >
            {collisionDebug.enabled ? "Ẩn vùng va chạm" : "Hiện vùng va chạm"}
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" role="menuitem" onClick={() => router.push("/")}>
          Về trang chính
        </Button>
      </div>
    </Card>
  );
}
