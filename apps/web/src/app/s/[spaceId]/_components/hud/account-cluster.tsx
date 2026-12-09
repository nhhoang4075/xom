"use client";

import type { Me } from "@xom/protocol";
import { Menu, type MenuItem } from "@xom/ui";
import { LogOut, Palette, Settings, SmilePlus, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { Avatar } from "#src/components/avatar.tsx";
import { NotificationBell } from "#src/components/notification-bell.tsx";
import { Soon } from "#src/components/soon.tsx";
import { soonMenuItem } from "#src/components/soon-menu-item.ts";
import { ThemeMenu } from "#src/components/theme-menu.tsx";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./account-cluster.module.css";
import surface from "./hud-surface.module.css";

export function AccountCluster({ me }: { me: Me | null }) {
  const router = useRouter();
  const { logout } = useAuth();
  if (!me) return null;

  const items: MenuItem[] = [
    { key: "profile", label: "Hồ sơ", icon: User, onSelect: () => router.push(`/u/${me.handle}`) },
    { key: "look", label: "Diện mạo", icon: Palette, onSelect: () => router.push("/me/look") },
    soonMenuItem("status", "Trạng thái", SmilePlus),
    { key: "settings", label: "Cài đặt", icon: Settings, onSelect: () => router.push("/settings") },
    { key: "logout", label: "Đăng xuất", icon: LogOut, danger: true, onSelect: () => void logout() },
  ];

  return (
    <div className={`${surface.surface} ${surface.pill} ${styles.cluster}`}>
      <Soon>
        <button type="button" className={styles.wallet} disabled aria-label="Ví Xu">
          <span className={styles.coin} aria-hidden="true" />
          <span className={styles.amount}>—</span>
        </button>
      </Soon>
      <ThemeMenu className={styles.bell} />
      <NotificationBell className={styles.bell} />
      <Menu
        align="end"
        items={items}
        trigger={
          <button type="button" className={styles.account} aria-label={`Tài khoản: ${me.displayName}`}>
            <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={32} />
          </button>
        }
      />
    </div>
  );
}
