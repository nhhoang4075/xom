"use client";

import { can } from "@xom/core/rules";
import type { MemberSettings, Space, UpdateMemberSettingsRequest } from "@xom/protocol";
import { Badge, EmptyState, Icon, Skeleton, Switch } from "@xom/ui";
import { House } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { FormError, Hint } from "#src/components/form-message.tsx";
import { useOptimisticPatch } from "#src/hooks/use-optimistic-patch.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./space-section.module.css";

interface SpaceItem {
  space: Space;
  memberSettings: MemberSettings;
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Chủ xóm",
  admin: "Quản lý",
  guest: "Khách",
};

const TOGGLES = [
  { key: "muteSpace", label: "Tắt thông báo" },
  { key: "muteSpaceChat", label: "Tắt thông báo chat" },
  { key: "pinned", label: "Ghim lên đầu" },
] as const;

function SpaceRow({
  space,
  initialSettings,
  onSettingSaved,
}: {
  space: Space;
  initialSettings: MemberSettings;
  onSettingSaved: (saved: MemberSettings) => void;
}) {
  const { value, update } = useOptimisticPatch<MemberSettings, Omit<UpdateMemberSettingsRequest, "revision">>(
    {
      queryKey: ["spaces", space.spaceId, "memberSettings"],
      load: () => api.memberSettings(space.spaceId),
      apply: (base, patch) => ({ ...base, ...patch }),
      save: async (patch, server) => {
        const saved = await api.updateMemberSettings(space.spaceId, { ...patch, revision: server.revision });
        onSettingSaved(saved);
        return saved;
      },
      successMessage: "Đã lưu",
      errorMessage: (error, patch) =>
        patch.pinned === true && error instanceof ApiError && error.code === "validation_failed"
          ? error.message
          : undefined,
    },
  );

  const settings = value ?? initialSettings;
  const role = space.myRole ? ROLE_LABELS[space.myRole] : undefined;

  return (
    <div className={styles.row}>
      <div className={styles.identity}>
        <Avatar photoKey={space.photoKey} displayName={space.name} userId={space.spaceId} size={32} />
        <span className={styles.name}>{space.name}</span>
        {role ? <Badge>{role}</Badge> : null}
        {space.myRole && can(space.myRole, "space.update") ? (
          <Link
            className="xom-btn"
            data-variant="secondary"
            data-size="sm"
            data-shape="rounded"
            href={`/s/${space.spaceId}/admin`}
            aria-label={`Quản lý xóm ${space.name}`}
          >
            <span className="xom-btn-content">Quản lý</span>
          </Link>
        ) : null}
      </div>
      <div className={styles.toggles}>
        {TOGGLES.map(({ key, label }) => (
          <div key={key} className={styles.toggle}>
            <span className={styles.toggleLabel} aria-hidden="true">
              {label}
            </span>
            <Switch
              label={`${label}: ${space.name}`}
              hideLabel
              checked={settings[key]}
              onCheckedChange={(checked) => update({ [key]: checked })}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function NoSpaces() {
  const router = useRouter();

  return (
    <EmptyState
      illustration={<Icon icon={House} size={24} />}
      message="Bạn chưa ở trong xóm nào"
      action={{ label: "Tạo xóm", onClick: () => router.push("/spaces/new") }}
    />
  );
}

export function SpaceSection() {
  const [spaces, setSpaces] = useState<SpaceItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .mySpaces()
      .then((res) => setSpaces(res.items))
      .catch((err) => setError(err instanceof Error ? err.message : "Không tải được danh sách xóm."));
  }, []);

  function saved(spaceId: string, memberSettings: MemberSettings) {
    setSpaces(
      (prev) =>
        prev?.map((item) => (item.space.spaceId === spaceId ? { ...item, memberSettings } : item)) ?? null,
    );
  }

  if (error) return <FormError>{error}</FormError>;
  if (!spaces) {
    return (
      <>
        <Skeleton />
        <Skeleton />
        <Skeleton />
      </>
    );
  }
  if (spaces.length === 0) return <NoSpaces />;

  return (
    <>
      {spaces.map((item) => (
        <SpaceRow
          key={item.space.spaceId}
          space={item.space}
          initialSettings={item.memberSettings}
          onSettingSaved={(next) => saved(item.space.spaceId, next)}
        />
      ))}
      <div className={styles.note}>
        <Hint>Ghim tối đa 5 xóm. Vẫn nhận yêu cầu vào phòng và nhắc sự kiện bạn tham dự.</Hint>
      </div>
    </>
  );
}
