"use client";

import type { Me, Presence } from "@xom/protocol";
import { Menu, type MenuItem, PRESENCE_LABELS } from "@xom/ui";
import { CircleDot, CircleMinus, LogOut, Palette, Settings, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { Avatar } from "#src/components/avatar.tsx";
import { NotificationBell } from "#src/components/notification-bell.tsx";
import { Soon } from "#src/components/soon.tsx";
import { ThemeMenu } from "#src/components/theme-menu.tsx";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./account-cluster.module.css";
import surface from "./hud-surface.module.css";

export function AccountCluster({
  me,
  presence,
  onSetPresence,
}: {
  me: Me | null;
  presence: Presence | undefined;
  onSetPresence: (state: "online" | "busy") => void;
}) {
  const router = useRouter();
  const { logout } = useAuth();
  if (!me) return null;

  const items: MenuItem[] = [
    { key: "profile", label: "Hồ sơ", icon: User, onSelect: () => router.push(`/u/${me.handle}`) },
    { key: "look", label: "Diện mạo", icon: Palette, onSelect: () => router.push("/me/look") },
    {
      key: "online",
      group: "Trạng thái",
      label: PRESENCE_LABELS.online,
      icon: CircleDot,
      checked: presence?.state === "online",
      disabled: !presence,
      onSelect: () => onSetPresence("online"),
    },
    {
      key: "busy",
      group: "Trạng thái",
      label: PRESENCE_LABELS.busy,
      icon: CircleMinus,
      checked: presence?.state === "busy",
      disabled: !presence,
      onSelect: () => onSetPresence("busy"),
    },
    { key: "settings", label: "Cài đặt", icon: Settings, onSelect: () => router.push("/settings") },
    { key: "logout", label: "Đăng xuất", icon: LogOut, danger: true, onSelect: () => void logout() },
  ];

  return (
    <div className={`${surface.surface} ${surface.pill} ${styles.cluster}`}>
      <Soon>
        <button type="button" className={styles.wallet} disabled aria-label="Ví Xu">
          <XuCoin size={24} />
          <span className={styles.amount}>—</span>
        </button>
      </Soon>
      <ThemeMenu className={styles.bell} />
      <NotificationBell className={styles.bell} />
      <Menu
        align="end"
        items={items}
        trigger={
          <button
            type="button"
            className={styles.account}
            aria-label={`Tài khoản: ${me.displayName}${presence ? `, ${PRESENCE_LABELS[presence.state]}` : ""}`}
          >
            <Avatar
              photoKey={me.photoKey}
              displayName={me.displayName}
              userId={me.userId}
              size={32}
              {...(presence && { presence: presence.state, activity: presence.activity })}
            />
          </button>
        }
      />
    </div>
  );
}
