"use client";

import type { Member, Presence, UserSummary } from "@xom/protocol";
import { Badge, Button, Field, Icon, List, ListRow, PRESENCE_LABELS } from "@xom/ui";
import { MapPin, MessageCircle } from "lucide-react";
import { useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { LookFigure } from "#src/components/look-figure.tsx";
import type { WorldModel } from "#src/lib/world/model.ts";
import styles from "./member-panel.module.css";

const ROLE_BADGES = {
  owner: { label: "Chủ xóm", tone: "owner" },
  admin: { label: "Quản lý", tone: "admin" },
  guest: { label: "Khách", tone: "guest" },
} as const;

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
  onFindNpc,
}: {
  model: WorldModel;
  members: Member[];
  onMessage: (user: UserSummary) => void;
  onFindNpc: () => void;
}) {
  const [query, setQuery] = useState("");
  const online = new Map([...model.avatars.values()].map((a) => [a.userId, a]));
  const needle = normalize(query.trim());

  const npc = model.npc && online.get(model.npc.userId);
  const visibleNpc = npc && normalize(npc.displayName).includes(needle) ? npc : null;
  const npcPresence = model.npc?.status === "idle" ? "online" : "busy";
  const rows: Row[] = members
    .filter((m) => m.user.userId !== model.npc?.userId && normalize(m.user.displayName).includes(needle))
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
        {visibleNpc && (
          <List className={styles.list}>
            <ListRow
              title={visibleNpc.displayName}
              badge={<Badge tone="accent">NPC</Badge>}
              description={visibleNpc.zoneId ? (model.zones.get(visibleNpc.zoneId)?.name ?? "Phòng") : "Sảnh"}
              leading={
                <span className={styles.portrait}>
                  <LookFigure
                    look={visibleNpc.look}
                    crop={{ top: 18, height: 32 }}
                    className={styles.figure}
                  />
                  <span
                    className={styles.dot}
                    data-presence={npcPresence}
                    role="img"
                    aria-label={PRESENCE_LABELS[npcPresence]}
                  />
                </span>
              }
              actions={
                <Button
                  size="sm"
                  shape="pill"
                  variant="icon"
                  aria-label={`Tìm ${visibleNpc.displayName}`}
                  onClick={onFindNpc}
                >
                  <Icon icon={MapPin} size={16} />
                </Button>
              }
            />
          </List>
        )}
        {!visibleNpc && ordered.length === 0 ? <p className={styles.empty}>Không có ai khớp.</p> : null}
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
                  description={PRESENCE_LABELS[presence.state]}
                  leading={
                    <Avatar
                      photoKey={member.user.photoKey}
                      displayName={member.user.displayName}
                      userId={member.user.userId}
                      size={40}
                      presence={presence.state}
                      activity={presence.activity}
                    />
                  }
                  badge={member.role === "member" ? undefined : <RoleBadge role={member.role} />}
                  actions={
                    member.user.userId === model.selfUserId ? undefined : (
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
