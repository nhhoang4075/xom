"use client";

import { can } from "@xom/core/rules";
import type { Space } from "@xom/protocol";
import { Icon, Menu, type MenuItem } from "@xom/ui";
import { Bug, ChevronDown, House, Link2, Settings, Shield, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Soon } from "#src/components/soon.tsx";
import { soonMenuItem } from "#src/components/soon-menu-item.ts";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { useCollisionDebug } from "#src/hooks/use-collision-debug.ts";
import surface from "./hud-surface.module.css";
import { InviteDialog } from "./invite-dialog.tsx";
import styles from "./space-card.module.css";

const MAX_STARS = 5;
const STAR_KEYS = ["one", "two", "three", "four", "five"];

export function SpaceCard({ spaceId, space }: { spaceId: string; space: Space | undefined }) {
  const router = useRouter();
  const collisionDebug = useCollisionDebug();
  const [inviteOpen, setInviteOpen] = useState(false);
  const name = space?.name;
  const stars = space ? Math.min(MAX_STARS, Math.max(1, Math.round(space.stars.total))) : 0;

  const items: MenuItem[] = [
    { key: "invite", label: "Mời vào xóm", icon: Link2, onSelect: () => setInviteOpen(true) },
    soonMenuItem("settings", "Cài đặt trong xóm", Settings),
    ...(space?.myRole && can(space.myRole, "space.update")
      ? [
          {
            key: "admin",
            label: "Quản lý xóm",
            icon: Shield,
            onSelect: () => router.push(`/s/${spaceId}/admin`),
          },
        ]
      : []),
    ...(collisionDebug.available
      ? [
          {
            key: "collision",
            label: collisionDebug.enabled ? "Ẩn vùng va chạm" : "Hiện vùng va chạm",
            icon: Bug,
            onSelect: collisionDebug.toggle,
          },
        ]
      : []),
    { key: "home", label: "Về trang chính", icon: House, onSelect: () => router.push("/") },
  ];

  return (
    <section className={`${surface.surface} ${styles.card}`} aria-label="Xóm">
      <div className={styles.top}>
        <Menu
          items={items}
          trigger={
            <button type="button" className={styles.name} aria-label={`Menu xóm ${name ?? ""}`.trim()}>
              <span className={surface.ellipsis} title={name}>
                {name ?? "…"}
              </span>
              <Icon icon={ChevronDown} size={16} />
            </button>
          }
        />
        <span className={styles.stars} role="img" aria-label={`${stars} sao`}>
          {STAR_KEYS.slice(0, stars).map((key) => (
            <Icon key={key} icon={Star} size={16} fill="currentColor" />
          ))}
        </span>
      </div>
      <div className={styles.bottom}>
        <Soon>
          <button type="button" className={styles.fund} disabled>
            <XuCoin size={12} />
            Quỹ xóm <span className={styles.amount}>—</span>
          </button>
        </Soon>
        {space ? <span className={surface.muted}>Cấp {space.spaceLevel}</span> : null}
      </div>
      <InviteDialog spaceId={spaceId} open={inviteOpen} onOpenChange={setInviteOpen} />
    </section>
  );
}
