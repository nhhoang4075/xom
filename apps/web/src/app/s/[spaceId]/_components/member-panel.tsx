"use client";

import type { Member } from "@xom/protocol";
import { Badge, Button, Field, Icon, List, ListRow } from "@xom/ui";
import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { Soon } from "#src/components/soon.tsx";
import type { WorldModel } from "#src/lib/world/model.ts";
import styles from "./member-panel.module.css";

const ROLE_LABELS: Record<string, string> = {
  owner: "Chủ xóm",
  admin: "Quản lý",
  guest: "Khách",
};

const PRESENCE_TEXT: Record<string, string> = {
  online: "Trực tuyến",
  away: "Vắng mặt",
  busy: "Bận",
};

type Row = { member: Member; presence: "online" | "away" | "busy" | "offline"; group: string };

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export function MemberPanel({ model, members }: { model: WorldModel; members: Member[] }) {
  const [query, setQuery] = useState("");
  const online = new Map([...model.avatars.values()].map((a) => [a.userId, a]));
  const needle = normalize(query.trim());

  const rows: Row[] = members
    .filter((m) => normalize(m.user.displayName).includes(needle))
    .map((member) => {
      const avatar = online.get(member.user.userId);
      const group = avatar
        ? avatar.zoneId
          ? (model.zones.get(avatar.zoneId)?.name ?? "Phòng")
          : "Sảnh"
        : "Không ở trong xóm";
      const presence = (avatar?.presence ?? "offline") as Row["presence"];
      return { member, presence, group };
    })
    .sort((x, y) => x.member.user.displayName.localeCompare(y.member.user.displayName, "vi"));

  const groups = new Map<string, Row[]>();
  for (const row of rows) groups.set(row.group, [...(groups.get(row.group) ?? []), row]);
  const ordered = [...groups.entries()].sort(
    ([a], [b]) => Number(a === "Không ở trong xóm") - Number(b === "Không ở trong xóm"),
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
        {ordered.length === 0 ? <p className={styles.empty}>Không có ai khớp.</p> : null}
        {ordered.map(([group, list]) => (
          <section key={group}>
            <h3 className={styles.group}>
              {group} · {list.length}
            </h3>
            <List>
              {list.map(({ member, presence }) => (
                <ListRow
                  key={member.user.userId}
                  title={member.user.displayName}
                  description={PRESENCE_TEXT[presence] ?? "Ngoại tuyến"}
                  leading={
                    <Avatar
                      photoKey={member.user.photoKey}
                      displayName={member.user.displayName}
                      userId={member.user.userId}
                      size={40}
                      presence={presence}
                    />
                  }
                  trailing={ROLE_LABELS[member.role] ? <Badge>{ROLE_LABELS[member.role]}</Badge> : undefined}
                  actions={
                    <Soon>
                      <Button variant="icon" size="sm" shape="pill" aria-label="Nhắn tin" disabled>
                        <Icon icon={MessageCircle} />
                      </Button>
                    </Soon>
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
