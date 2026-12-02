"use client";

import type { Member } from "@xom/protocol";
import { Avatar } from "#src/components/avatar.tsx";
import type { WorldModel } from "#src/lib/world/model.ts";

export function MemberPanel({ model, members }: { model: WorldModel; members: Member[] }) {
  const online = new Map([...model.avatars.values()].map((a) => [a.userId, a]));
  const rows = members
    .map((m) => ({ m, a: online.get(m.user.userId) }))
    .sort(
      (x, y) =>
        Number(!!y.a) - Number(!!x.a) || x.m.user.displayName.localeCompare(y.m.user.displayName, "vi"),
    );

  return (
    <>
      <p className="hud-members-summary hud-muted">
        {online.size} đang online / {members.length}
      </p>
      <ul className="hud-members" data-testid="members">
        {rows.map(({ m, a }) => (
          <li className="hud-member" key={m.user.userId}>
            <span className="hud-member-avatar">
              <Avatar
                photoKey={m.user.photoKey}
                displayName={m.user.displayName}
                userId={m.user.userId}
                size={24}
              />
              <span className="hud-presence" data-presence={a?.presence ?? "offline"} />
            </span>
            <span className="hud-ellipsis hud-member-name" title={m.user.displayName}>
              {m.user.displayName}
            </span>
            {a?.zoneId ? (
              <span className="hud-ellipsis hud-member-zone hud-muted">
                · {model.zones.get(a.zoneId)?.name}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
