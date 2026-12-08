"use client";

import { Button, Icon, Logo, Menu } from "@xom/ui";
import { LogOut, Palette, Search, Settings, User } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Avatar } from "#src/components/avatar.tsx";
import { NotificationBell } from "#src/components/notification-bell.tsx";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./outside-bar.module.css";
import { Soon } from "./soon.tsx";
import { ThemeMenu } from "./theme-menu.tsx";

export function OutsideBar() {
  const { me, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();

  const link = (href: string, label: string) => (
    <Link href={href} className={styles.link} aria-current={path === href ? "page" : undefined}>
      {label}
    </Link>
  );

  return (
    <header className={styles.wrap}>
      <div className={styles.bar}>
        <Link href={me ? "/home" : "/"} className={styles.home}>
          <Logo />
        </Link>
        {me ? link("/home", "Bảng tin") : null}
        {link("/spaces", "Khám phá")}
        <span className={styles.spacer} />
        {me ? (
          <>
            <Soon className={styles.searchSlot}>
              <button type="button" className={styles.search} disabled>
                <Icon icon={Search} size={16} />
                Tìm…
                <kbd className={styles.kbd}>⌘K</kbd>
              </button>
            </Soon>
            <ThemeMenu className={styles.bell} />
            <NotificationBell className={styles.bell} />
            <Menu
              align="end"
              trigger={
                <button type="button" className={styles.account} aria-label={`Tài khoản: ${me.displayName}`}>
                  <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={32} />
                </button>
              }
              items={[
                {
                  key: "profile",
                  label: "Hồ sơ",
                  icon: User,
                  onSelect: () => router.push(`/u/${me.handle}`),
                },
                {
                  key: "look",
                  label: "Diện mạo",
                  icon: Palette,
                  onSelect: () => router.push("/me/look"),
                },
                {
                  key: "settings",
                  label: "Cài đặt",
                  icon: Settings,
                  onSelect: () => router.push("/settings"),
                },
                { key: "logout", label: "Đăng xuất", icon: LogOut, onSelect: () => void logout() },
              ]}
            />
          </>
        ) : null}
        {me === null ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => router.push("/login")}>
              Đăng nhập
            </Button>
            <Button size="sm" onClick={() => router.push("/spaces/new")}>
              Tạo xóm
            </Button>
          </>
        ) : null}
      </div>
    </header>
  );
}
