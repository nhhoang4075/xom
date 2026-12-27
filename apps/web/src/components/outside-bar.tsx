"use client";

import { Button, Logo, Menu } from "@xom/ui";
import { LogOut, Palette, Settings, User } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Avatar } from "#src/components/avatar.tsx";
import { NotificationBell } from "#src/components/notification-bell.tsx";
import { QuickSearch } from "#src/components/quick-search.tsx";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./outside-bar.module.css";
import { ThemeMenu } from "./theme-menu.tsx";

export function OutsideBar() {
  const { me, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const showFeed = me !== null;

  const link = (href: string, label: string) => (
    <Link href={href} className={styles.link} aria-current={path === href ? "page" : undefined}>
      {label}
    </Link>
  );

  return (
    <header className={styles.wrap}>
      <div className={styles.bar}>
        <Link href={showFeed ? "/home" : "/"} className={styles.home}>
          <Logo />
        </Link>
        {showFeed ? link("/home", "Bảng tin") : null}
        {link("/spaces", "Khám phá")}
        <span className={styles.spacer} />
        {me ? (
          <>
            <QuickSearch />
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
