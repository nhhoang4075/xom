"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./settings-nav.module.css";

const GROUPS = [
  {
    label: "Tài khoản",
    items: [
      { href: "/settings", label: "Tài khoản" },
      { href: "/settings/appearance", label: "Giao diện" },
      { href: "/settings/notifications", label: "Thông báo" },
      { href: "/settings/privacy", label: "Riêng tư" },
      { href: "/settings/focus", label: "Tập trung" },
      { href: "/settings/display", label: "Hiển thị" },
    ],
  },
  { label: "Xóm", items: [{ href: "/settings/spaces", label: "Xóm của tôi" }] },
  { label: "Thiết bị này", items: [{ href: "/settings/devices", label: "Thiết bị" }] },
] as const;

function revealLink(link: HTMLAnchorElement | null) {
  link?.scrollIntoView({ block: "nearest", inline: "center" });
}

export function SettingsNav() {
  const pathname = usePathname();

  return (
    <nav className={styles.nav} aria-label="Cài đặt">
      {GROUPS.map((group, index) => (
        <div key={group.label} className={styles.group}>
          <p id={`settings-nav-${index}`} className={styles.eyebrow}>
            {group.label}
          </p>
          <ul className={styles.list} aria-labelledby={`settings-nav-${index}`}>
            {group.items.map((item) => {
              const current = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    ref={current ? revealLink : undefined}
                    href={item.href}
                    className={styles.item}
                    aria-current={current ? "page" : undefined}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
