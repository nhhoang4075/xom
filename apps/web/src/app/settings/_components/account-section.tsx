"use client";

import { Button } from "@xom/ui";
import { Soon } from "#src/components/soon.tsx";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./account-section.module.css";
import { AvatarEditor } from "./avatar-editor.tsx";
import { ProfileForm } from "./profile-form.tsx";
import { SettingRow } from "./setting-row.tsx";

export function AccountSection() {
  const { me } = useAuth();

  return (
    <>
      <div className={styles.profile}>
        <AvatarEditor />
        <ProfileForm />
      </div>
      <SettingRow title="Email" {...(me?.email ? { hint: me.email } : {})} control="action" />
      <SettingRow title="Tải dữ liệu của tôi" hint="Nhận một bản sao dữ liệu tài khoản." control="action">
        <Soon>
          <Button disabled>Tải về</Button>
        </Soon>
      </SettingRow>
      <SettingRow title="Xoá tài khoản" hint="Xoá vĩnh viễn tài khoản và dữ liệu của bạn." control="action">
        <Soon>
          <Button variant="danger" disabled>
            Xoá tài khoản
          </Button>
        </Soon>
      </SettingRow>
    </>
  );
}
