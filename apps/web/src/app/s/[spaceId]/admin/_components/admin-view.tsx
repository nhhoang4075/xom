import type { Role } from "@xom/core/rules";
import type { Space } from "@xom/protocol";
import { Badge, Button } from "@xom/ui";
import { FormError } from "#src/components/form-message.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import styles from "./space-admin.module.css";

export const roleLabels: Record<Role, string> = {
  owner: "Chủ xóm",
  admin: "Quản lý",
  member: "Thành viên",
  guest: "Khách",
};

export const visibilityLabels: Record<Space["visibility"], string> = {
  public: "Công khai",
  unlisted: "Giới hạn",
  private: "Riêng tư",
};

const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short" });
const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });

export function AdminDate({ value, withTime = false }: { value: string | null; withTime?: boolean }) {
  if (!value)
    return (
      <>
        <span aria-hidden="true">—</span>
        <span className="xom-visually-hidden">Chưa có dữ liệu</span>
      </>
    );
  return <time dateTime={value}>{(withTime ? dateTime : date).format(new Date(value))}</time>;
}

export function RoleBadge({ role }: { role: Role }) {
  return <Badge tone={role === "member" ? "neutral" : role}>{roleLabels[role]}</Badge>;
}

export function AdminLoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className={styles.surface}>
      <FormError>{message}</FormError>
      <Button size="sm" onClick={retry}>
        Thử lại
      </Button>
    </div>
  );
}

export function AdminSaveError({ error }: { error: Error | null }) {
  return error ? (
    <FormError>{error instanceof ApiError ? error.message : "Không lưu được. Hãy thử lại."}</FormError>
  ) : null;
}
