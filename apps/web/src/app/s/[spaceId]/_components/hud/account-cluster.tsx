"use client";

import type { Me, Presence } from "@xom/protocol";
import { Button, Dialog, Icon, Menu, type MenuItem, PRESENCE_LABELS } from "@xom/ui";
import { Check, LogOut, Palette, Settings, SmilePlus, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { NotificationBell } from "#src/components/notification-bell.tsx";
import { Soon } from "#src/components/soon.tsx";
import { ThemeMenu } from "#src/components/theme-menu.tsx";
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
  const [statusOpen, setStatusOpen] = useState(false);
  const router = useRouter();
  const { logout } = useAuth();
  if (!me) return null;

  const items: MenuItem[] = [
    { key: "profile", label: "Hồ sơ", icon: User, onSelect: () => router.push(`/u/${me.handle}`) },
    { key: "look", label: "Diện mạo", icon: Palette, onSelect: () => router.push("/me/look") },
    {
      key: "status",
      label: "Trạng thái",
      icon: SmilePlus,
      disabled: !presence,
      onSelect: () => setStatusOpen(true),
    },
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
      <Dialog
        title="Trạng thái"
        description="Khi đang Trực tuyến, bạn sẽ chuyển sang Vắng mặt sau hơn 10 phút không hoạt động."
        open={statusOpen}
        onOpenChange={setStatusOpen}
        actions={(["online", "busy"] as const).map((state) => (
          <Button
            key={state}
            variant={presence?.state === state ? "primary" : "secondary"}
            aria-pressed={presence?.state === state}
            disabled={!presence}
            onClick={() => {
              onSetPresence(state);
              setStatusOpen(false);
            }}
          >
            {presence?.state === state && <Icon icon={Check} />}
            {PRESENCE_LABELS[state]}
          </Button>
        ))}
      />
    </div>
  );
}
