import { Card, CardTray, Icon } from "@xom/ui";
import { House, Monitor, User } from "lucide-react";
import type { ReactNode } from "react";
import page from "#src/components/page.module.css";
import styles from "./settings-panel.module.css";

const SCOPES = {
  account: { icon: User, label: "Áp dụng trên mọi thiết bị", hint: null },
  space: { icon: House, label: "Chỉ trong xóm này", hint: null },
  device: { icon: Monitor, label: "Chỉ trên thiết bị này", hint: "Máy khác của bạn giữ cài đặt riêng." },
} as const;

export type SettingsScope = keyof typeof SCOPES;

export function SettingsPanel({
  title,
  scope,
  children,
}: {
  title: string;
  scope: SettingsScope;
  children: ReactNode;
}) {
  const { icon, label, hint } = SCOPES[scope];

  return (
    <CardTray>
      <Card as="section" padding="none" aria-labelledby="settings-panel-title">
        <div className={styles.body}>
          <h2 id="settings-panel-title" className={page.title2xl}>
            {title}
          </h2>
          <div className={styles.scope}>
            <span className={styles.scopeLabel}>
              <Icon icon={icon} size={16} />
              {label}
            </span>
            {hint ? <p className={page.subtle}>{hint}</p> : null}
          </div>
          {children}
        </div>
      </Card>
    </CardTray>
  );
}
