"use client";

import type { Member } from "@xom/protocol";
import { useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import type { WorldModel } from "#src/lib/world/model.ts";

/** Khung danh sách thành viên: người đang online (có avatar) xếp trước và hiện phòng đang đứng; nút "Tạo lời mời" gọi `POST /spaces/:id/invites` và hiện link. */
export function MemberPanel({
  spaceId,
  model,
  members,
}: {
  spaceId: string;
  model: WorldModel;
  members: Member[];
}) {
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const online = new Map([...model.avatars.values()].map((a) => [a.userId, a]));
  const rows = members
    .map((m) => ({ m, a: online.get(m.user.userId) }))
    .sort(
      (x, y) =>
        Number(!!y.a) - Number(!!x.a) || x.m.user.displayName.localeCompare(y.m.user.displayName, "vi"),
    );

  async function invite() {
    setError(null);
    try {
      setInviteUrl((await api.createInvite(spaceId)).url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được lời mời.");
    }
  }

  return (
    <div className="panel">
      <h2>
        Thành viên ({online.size} đang online / {members.length})
      </h2>
      <ul className="members" data-testid="members">
        {rows.map(({ m, a }) => (
          <li key={m.user.userId}>
            <span className={`dot ${a ? a.presence : ""}`} />
            <span>{m.user.displayName}</span>
            {a?.zoneId ? <span className="muted">· {model.zones.get(a.zoneId)?.name}</span> : null}
          </li>
        ))}
      </ul>
      <div className="stack" style={{ marginTop: 8 }}>
        <button type="button" className="btn" onClick={invite}>
          Tạo lời mời
        </button>
        {inviteUrl ? (
          <input type="text" readOnly value={inviteUrl} onFocus={(e) => e.currentTarget.select()} />
        ) : null}
        {error ? <p className="error">{error}</p> : null}
      </div>
    </div>
  );
}
