"use client";

import { can } from "@xom/core/rules";
import type { Space } from "@xom/protocol";
import { Icon, Menu, type MenuItem } from "@xom/ui";
import { Bug, ChevronDown, House, Link2, Shield, Trophy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCollisionDebug } from "#src/hooks/use-collision-debug.ts";
import { useLeaveGuard } from "#src/providers/leave-guard.tsx";
import { TableTennisStandingsDialog } from "../table-tennis-standings-dialog.tsx";
import { FundChip } from "./fund-chip.tsx";
import surface from "./hud-surface.module.css";
import { InviteDialog } from "./invite-dialog.tsx";
import styles from "./space-card.module.css";

const MAX_STARS = 5;
const STAR_KEYS = ["one", "two", "three", "four", "five"];

function SpaceStar() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#6b4210"
        d="M7 0h2v1h1v2h1v2h4v1h1v2h-2v1h-1v2h1v4h-3v-1H9v-1H7v1H5v1H2v-4h1V9H2V8H0V6h1V5h4V3h1V1h1z"
      />
      <path
        fill="#f5b82e"
        d="M7 1h2v2h1v3h5v1h-1v1h-1v1h-1v2h1v3h-2v-1H9v-1H7v1H5v1H3v-3h1V9H3V8H2V7H1V6h5V3h1z"
      />
      <path
        fill="#ffe58a"
        d="M7 1h1v2H7zM6 3h1v3H6zM1 6h5v1H1zM2 7h1v1H2zM3 8h1v1H3zM4 9h1v2H4zM3 11h1v2H3z"
      />
      <path
        fill="#c98a14"
        d="M9 3h1v2H9zM14 6h1v1h-1zM13 7h1v1h-1zM12 8h1v1h-1zM11 9h1v2h-1zM12 11h1v3h-2v-1h1zM7 11h2v1H7zM6 12h1v1H6zM9 12h1v1H9zM4 13h1v1H4z"
      />
    </svg>
  );
}

export function SpaceCard({
  spaceId,
  space,
  fundOpen = false,
  onOpenFund,
}: {
  spaceId: string;
  space: Space | undefined;
  fundOpen?: boolean;
  onOpenFund?: (button: HTMLElement) => void;
}) {
  const router = useRouter();
  const guardLeave = useLeaveGuard();
  const collisionDebug = useCollisionDebug();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [standingsOpen, setStandingsOpen] = useState(false);
  const name = space?.name;
  const stars = space ? Math.min(MAX_STARS, Math.max(1, Math.round(space.stars.total))) : 0;

  const items: MenuItem[] = [
    { key: "invite", label: "Mời vào xóm", icon: Link2, onSelect: () => setInviteOpen(true) },
    {
      key: "table-tennis",
      label: "Xếp hạng bóng bàn",
      icon: Trophy,
      onSelect: () => setStandingsOpen(true),
    },
    ...(space?.myRole && can(space.myRole, "space.update")
      ? [
          {
            key: "admin",
            label: "Quản lý xóm",
            icon: Shield,
            onSelect: () => guardLeave(() => router.push(`/s/${spaceId}/admin`)),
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
    { key: "home", label: "Về trang chính", icon: House, onSelect: () => guardLeave(() => router.push("/")) },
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
            <SpaceStar key={key} />
          ))}
        </span>
      </div>
      <div className={styles.bottom}>
        <FundChip spaceId={spaceId} pressed={fundOpen} onOpen={onOpenFund} />
        {space ? <span className={surface.muted}>Cấp {space.spaceLevel}</span> : null}
      </div>
      <InviteDialog spaceId={spaceId} open={inviteOpen} onOpenChange={setInviteOpen} />
      <TableTennisStandingsDialog spaceId={spaceId} open={standingsOpen} onOpenChange={setStandingsOpen} />
    </section>
  );
}
