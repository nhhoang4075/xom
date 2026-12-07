"use client";

import { Logo, Menu } from "@xom/ui";
import { LogOut, Settings, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar } from "#src/components/avatar.tsx";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./outside-bar.module.css";

export function OutsideBar() {
  const { me, logout } = useAuth();
  const router = useRouter();

  return (
    <header className={styles.wrap}>
      <div className={styles.bar}>
        <Link href="/" className={styles.home}>
          <Logo />
        </Link>
        {me ? (
          <Menu
            align="end"
            trigger={
              <button type="button" className={styles.account} aria-label={`Tài khoản: ${me.displayName}`}>
                <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={32} />
              </button>
            }
            items={[
              { key: "profile", label: "Hồ sơ", icon: User, onSelect: () => router.push(`/u/${me.handle}`) },
              { key: "settings", label: "Cài đặt", icon: Settings, onSelect: () => router.push("/settings") },
              { key: "logout", label: "Đăng xuất", icon: LogOut, onSelect: () => void logout() },
            ]}
          />
        ) : null}
      </div>
    </header>
  );
}
