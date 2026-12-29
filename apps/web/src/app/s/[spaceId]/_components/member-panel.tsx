"use client";

import { type Member, NPC_PROFILES, type NpcKey, type Presence, type UserSummary } from "@xom/protocol";
import { Badge, Button, Field, FOCUSING_LABEL, Icon, List, ListRow, PRESENCE_LABELS } from "@xom/ui";
import { Heart, MapPin, MessageCircle } from "lucide-react";
import { useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { LookFigure } from "#src/components/look-figure.tsx";
import { PORTRAIT_CROP } from "#src/lib/look/portrait.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import styles from "./member-panel.module.css";

const ROLE_BADGES = {
  owner: { label: "Chủ xóm", tone: "owner" },
  admin: { label: "Quản lý", tone: "admin" },
  guest: { label: "Khách", tone: "guest" },
} as const;

const statusLabel = ({ state, activity }: Presence) =>
  activity === "focusing" && state !== "offline" ? FOCUSING_LABEL : PRESENCE_LABELS[state];

type Row = { member: Member; presence: Presence; group: string };

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function RoleBadge({ role }: { role: keyof typeof ROLE_BADGES }) {
  return <Badge tone={ROLE_BADGES[role].tone}>{ROLE_BADGES[role].label}</Badge>;
}

export function MemberPanel({
  model,
  members,
  onMessage,
  onThanks,
  onFindNpc,
}: {
  model: WorldModel;
  members: Member[];
  onMessage: (user: UserSummary) => void;
  onThanks?: (userId: string) => void;
  onFindNpc: (npcKey: NpcKey) => void;
}) {
  const [query, setQuery] = useState("");
  const online = new Map([...model.avatars.values()].map((a) => [a.userId, a]));
  const needle = normalize(query.trim());
  const npcUserIds = new Set([...model.npcs.values()].map((npc) => npc.userId));
  const residents = NPC_PROFILES.flatMap((profile) => {
    const state = model.npcs.get(profile.key);
    const avatar = state && online.get(state.userId);
    if (!state || !avatar || !normalize(profile.displayName).includes(needle)) return [];
    const presence: Presence["state"] = state.status === "idle" ? "online" : "busy";
    const group = avatar.zoneId ? (model.zones.get(avatar.zoneId)?.name ?? "Phòng") : "Sảnh";
    return [{ profile, presence, group }];
  });
  const rows: Row[] = members
    .filter((m) => !npcUserIds.has(m.user.userId) && normalize(m.user.displayName).includes(needle))
    .map((member) => {
      const avatar = online.get(member.user.userId);
      const group = avatar
        ? avatar.zoneId
          ? (model.zones.get(avatar.zoneId)?.name ?? "Phòng")
          : "Sảnh"
        : "Ngoại tuyến";
      const presence: Presence = avatar?.presence ?? { state: "offline", activity: null };
      return { member, presence, group };
    })
    .sort((x, y) => x.member.user.displayName.localeCompare(y.member.user.displayName, "vi"));

  const groups = new Map<string, Row[]>();
  for (const row of rows) groups.set(row.group, [...(groups.get(row.group) ?? []), row]);
  const ordered = [...groups.entries()].sort(
    ([a], [b]) => Number(a === "Ngoại tuyến") - Number(b === "Ngoại tuyến"),
  );

  return (
    <>
      <div className={styles.search}>
        <Field
          label="Tìm theo tên"
          hideLabel
          type="search"
          placeholder="Tìm theo tên"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className={styles.scroll} data-testid="members">
        {residents.length > 0 && (
          <section>
            <h3 className={styles.group}>Nhân vật trong xóm · {residents.length}</h3>
            <List className={styles.list}>
              {residents.map(({ profile, presence, group }) => (
                <ListRow
                  key={profile.key}
                  title={profile.displayName}
                  badge={<Badge tone="accent">NPC</Badge>}
                  description={group}
                  leading={
                    <span className={styles.portrait}>
                      <LookFigure look={profile.look} crop={PORTRAIT_CROP} className={styles.figure} />
                      <span
                        className={styles.dot}
                        data-presence={presence}
                        role="img"
                        aria-label={PRESENCE_LABELS[presence]}
                      />
                    </span>
                  }
                  actions={
                    <Button
                      size="sm"
                      shape="pill"
                      variant="icon"
                      aria-label={`Tìm ${profile.displayName}`}
                      tooltip="Tìm"
                      onClick={() => onFindNpc(profile.key)}
                    >
                      <Icon icon={MapPin} size={16} />
                    </Button>
                  }
                />
              ))}
            </List>
          </section>
        )}
        {residents.length === 0 && ordered.length === 0 ? (
          <p className={styles.empty}>Không có ai khớp.</p>
        ) : null}
        {ordered.map(([group, list]) => (
          <section key={group}>
            <h3 className={styles.group}>
              {group} · {list.length}
            </h3>
            <List className={styles.list}>
              {list.map(({ member, presence }) => (
                <ListRow
                  key={member.user.userId}
                  title={member.user.displayName}
                  description={statusLabel(presence)}
                  leading={
                    <a
                      className={styles.profileLink}
                      href={`/u/${encodeURIComponent(member.user.handle)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Xem hồ sơ của ${member.user.displayName}`}
                      title="Xem hồ sơ"
                    >
                      <Avatar
                        photoKey={member.user.photoKey}
                        displayName={member.user.displayName}
                        userId={member.user.userId}
                        size={40}
                        presence={presence.state}
                        activity={presence.activity}
                      />
                    </a>
                  }
                  badge={member.role === "member" ? undefined : <RoleBadge role={member.role} />}
                  actions={
                    member.user.userId === model.selfUserId ? undefined : (
                      <>
                        {onThanks && member.role !== "guest" && model.role !== "guest" && (
                          <Button
                            variant="icon"
                            size="sm"
                            shape="pill"
                            aria-label={`Cảm ơn ${member.user.displayName}`}
                            tooltip="Cảm ơn"
                            onClick={() => onThanks(member.user.userId)}
                          >
                            <Icon icon={Heart} />
                          </Button>
                        )}
                        <Button
                          variant="icon"
                          size="sm"
                          shape="pill"
                          aria-label={`Nhắn tin cho ${member.user.displayName}`}
                          tooltip="Nhắn tin"
                          onClick={() => onMessage(member.user)}
                        >
                          <Icon icon={MessageCircle} />
                        </Button>
                      </>
                    )
                  }
                />
              ))}
            </List>
          </section>
        ))}
      </div>
    </>
  );
}
