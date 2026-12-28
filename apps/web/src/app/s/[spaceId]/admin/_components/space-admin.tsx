"use client";

import { useQuery } from "@tanstack/react-query";
import { can } from "@xom/core/rules";
import type { Space } from "@xom/protocol";
import { EmptyState, Icon, Skeleton } from "@xom/ui";
import { ArrowLeft, Flag, House, Link2, Map as MapIcon, Shield, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { Avatar } from "#src/components/avatar.tsx";
import page from "#src/components/page.module.css";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import { AdminBans } from "./admin-bans.tsx";
import { AdminInvites } from "./admin-invites.tsx";
import { AdminJoinRequests } from "./admin-join-requests.tsx";
import { AdminMembers } from "./admin-members.tsx";
import { AdminReports } from "./admin-reports.tsx";
import { AdminRooms } from "./admin-rooms.tsx";
import { AdminSpaceSettings } from "./admin-space-settings.tsx";
import { AdminDate, AdminLoadError, visibilityLabels } from "./admin-view.tsx";
import styles from "./space-admin.module.css";

const tabs = [
  { id: "space", label: "Xóm", icon: House },
  { id: "members", label: "Thành viên", icon: Users },
  { id: "join-requests", label: "Yêu cầu tham gia", icon: UserPlus },
  { id: "invites", label: "Lời mời", icon: Link2 },
  { id: "rooms", label: "Phòng", icon: MapIcon },
  { id: "moderation", label: "Kiểm duyệt", icon: Flag },
] as const;

function revealTab(link: HTMLAnchorElement | null) {
  link?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function Overview({ space }: { space: Space }) {
  return (
    <div className={styles.metrics}>
      <dl className={styles.surface}>
        <dt>Thành viên</dt>
        <dd>{space.memberCount.toLocaleString("vi-VN")}</dd>
      </dl>
      <dl className={styles.surface}>
        <dt>Ngày thành lập</dt>
        <dd>
          <AdminDate value={space.createdAt} />
        </dd>
      </dl>
    </div>
  );
}

export function SpaceAdmin({ spaceId, tab }: { spaceId: string; tab?: string }) {
  const me = useRequireMe();
  const spaceQuery = useQuery({
    queryKey: ["spaceAdmin", me?.userId, spaceId, "space"],
    queryFn: () => api.space(spaceId),
    enabled: !!me,
    retry: false,
  });

  if (!me || spaceQuery.isPending) {
    return (
      <main className={page.page} aria-label="Đang tải trang quản trị xóm" aria-busy="true">
        <Skeleton />
        <Skeleton variant="card" />
      </main>
    );
  }

  const space = spaceQuery.data;
  if (
    spaceQuery.error &&
    !(spaceQuery.error instanceof ApiError && [403, 404].includes(spaceQuery.error.status))
  ) {
    return (
      <main className={page.page}>
        <h1 className={page.title3xl}>Quản lý xóm</h1>
        <AdminLoadError message="Không tải được thông tin xóm." retry={() => void spaceQuery.refetch()} />
      </main>
    );
  }

  if (!space?.myRole || !can(space.myRole, "space.update")) {
    return (
      <main className={page.page}>
        <EmptyState
          illustration={<Icon icon={Shield} size={24} />}
          message="Bạn không có quyền quản trị xóm này."
        />
        <Link className={styles.back} href="/settings/spaces">
          Về xóm của tôi
        </Link>
      </main>
    );
  }

  const active = tabs.find((item) => item.id === tab) ?? tabs[0];
  const key = ["spaceAdmin", me.userId, spaceId] as const;

  return (
    <main className={`${page.page} ${styles.page}`} aria-label="Quản lý xóm">
      <aside className={styles.sidebar}>
        <Link className={styles.back} href={`/s/${spaceId}`}>
          <Icon icon={ArrowLeft} size={16} />
          Vào xóm
        </Link>
        <div className={styles.identity}>
          <Avatar userId={spaceId} displayName={space.name} photoKey={space.photoKey} size={40} />
          <div>
            <strong>{space.name}</strong>
            <span className={styles.meta}>{visibilityLabels[space.visibility]}</span>
          </div>
        </div>
        <nav className={styles.nav} aria-label="Quản lý xóm">
          {tabs.map(({ id, label, icon }) => (
            <Link
              key={id}
              href={id === "space" ? `/s/${spaceId}/admin` : `/s/${spaceId}/admin?tab=${id}`}
              aria-current={active.id === id ? "page" : undefined}
              ref={active.id === id ? revealTab : undefined}
              scroll={false}
            >
              <Icon icon={icon} size={16} />
              {label}
            </Link>
          ))}
        </nav>
      </aside>
      <section
        key={`${me.userId}/${spaceId}/${active.id}`}
        className={styles.panel}
        aria-labelledby="admin-section"
      >
        <h1 id="admin-section" className={page.title3xl}>
          {active.label}
        </h1>
        {active.id === "members" && (
          <AdminMembers
            spaceId={spaceId}
            actorRole={space.myRole}
            actorId={me.userId}
            queryKey={[...key, "members"]}
          />
        )}
        {active.id === "join-requests" && (
          <AdminJoinRequests spaceId={spaceId} adminKey={key} queryKey={[...key, "joinRequests"]} />
        )}
        {active.id === "invites" && (
          <AdminInvites spaceId={spaceId} actorRole={space.myRole} queryKey={[...key, "invites"]} />
        )}
        {active.id === "rooms" && <AdminRooms spaceId={spaceId} queryKey={[...key, "rooms"]} />}
        {active.id === "moderation" && (
          <>
            <h2 className={page.title2xl}>Báo cáo đang chờ</h2>
            <AdminReports spaceId={spaceId} queryKey={[...key, "reports"]} />
            <h2 className={page.title2xl}>Người bị cấm</h2>
            <AdminBans spaceId={spaceId} queryKey={[...key, "bans"]} />
          </>
        )}
        {active.id === "space" && (
          <>
            <Overview space={space} />
            <AdminSpaceSettings space={space} queryKey={[...key, "space"]} />
          </>
        )}
      </section>
    </main>
  );
}
