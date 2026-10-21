"use client";

import type { MemberSettings, Space, UpdateMemberSettingsRequest } from "@xom/protocol";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useOptimisticPatch } from "#src/hooks/use-optimistic-patch.ts";
import { api } from "#src/lib/api/endpoints.ts";

interface SpaceItem {
  space: Space;
  memberSettings: MemberSettings;
}

function SpaceCard({
  space,
  initialSettings,
  onSettingSaved,
}: {
  space: Space;
  initialSettings: MemberSettings;
  onSettingSaved?: (saved: MemberSettings) => void;
}) {
  const { value, update } = useOptimisticPatch<
    MemberSettings,
    Omit<UpdateMemberSettingsRequest, "revision">
  >({
    queryKey: ["spaces", space.spaceId, "memberSettings"],
    load: () => api.memberSettings(space.spaceId),
    apply: (base, patch) => ({
      ...base,
      ...patch,
    }),
    save: (patch, server) =>
      api.updateMemberSettings(space.spaceId, {
        ...patch,
        revision: server.revision,
      }),
    successMessage: "Đã lưu",
  });

  const settings = value ?? initialSettings;

  useEffect(() => {
    if (value) {
      onSettingSaved?.(value);
    }
  }, [value, onSettingSaved]);

  return (
    <div
      className="card stack"
      style={{
        padding: "var(--xom-space-4)",
        gap: "var(--xom-space-3)",
      }}
    >
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div className="row" style={{ gap: "var(--xom-space-2)", alignItems: "center" }}>
            <h3 style={{ margin: 0 }}>{space.name}</h3>
            {settings.pinned && (
              <span
                className="muted"
                style={{
                  fontSize: "var(--xom-text-xs)",
                  padding: "2px 6px",
                  borderRadius: "var(--xom-radius-sm)",
                  background: "var(--xom-color-border)",
                }}
              >
                Đã ghim
              </span>
            )}
          </div>
          <p className="muted" style={{ margin: 0, fontSize: "var(--xom-text-xs)" }}>
            Chỉ trong xóm này · {space.memberCount} thành viên
          </p>
        </div>
        <Link href={`/s/${space.spaceId}`} className="btn" style={{ fontSize: "var(--xom-text-sm)" }}>
          Vào xóm
        </Link>
      </div>

      <div className="stack" style={{ gap: "var(--xom-space-2)" }}>
        <label
          className="row"
          style={{ justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
        >
          <div>
            <strong>Tắt thông báo xóm</strong>
            <p className="muted" style={{ margin: 0, fontSize: "var(--xom-text-xs)" }}>
              vẫn nhận xin vào khi mình đang trong phòng và nhắc sự kiện mình tham gia
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.muteSpace}
            onChange={(e) => update({ muteSpace: e.target.checked })}
          />
        </label>

        <label
          className="row"
          style={{ justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
        >
          <div>
            <strong>Tắt chat xóm</strong>
            <p className="muted" style={{ margin: 0, fontSize: "var(--xom-text-xs)" }}>
              Tắt thông báo tin nhắn trong kênh chat chung của xóm
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.muteSpaceChat}
            onChange={(e) => update({ muteSpaceChat: e.target.checked })}
          />
        </label>

        <label
          className="row"
          style={{ justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
        >
          <div>
            <strong>Ghim xóm</strong>
            <p className="muted" style={{ margin: 0, fontSize: "var(--xom-text-xs)" }}>
              Đưa xóm lên đầu danh sách xóm của tôi (tối đa 5 xóm)
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.pinned}
            onChange={(e) => update({ pinned: e.target.checked })}
          />
        </label>
      </div>
    </div>
  );
}

/** Tab "Xóm" trong cài đặt (S18): tắt thông báo, tắt chat, ghim xóm (tối đa 5). */
export function SpaceSection() {
  const [spaces, setSpaces] = useState<SpaceItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .mySpaces()
      .then((res) => {
        setSpaces(res.items);
        setLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Không tải được danh sách xóm.");
        setLoading(false);
      });
  }, []);

  return (
    <div className="stack" style={{ gap: "var(--xom-space-4)" }}>
      <div>
        <h2
          style={{
            fontSize: "var(--xom-text-lg)",
            color: "var(--xom-color-text)",
            textTransform: "none",
            marginBottom: "var(--xom-space-1)",
          }}
        >
          Xóm
        </h2>
        <p className="muted" style={{ margin: 0, fontSize: "var(--xom-text-sm)" }}>
          Cài đặt áp dụng riêng cho từng xóm bạn tham gia. Ghim xóm tối đa 5 xóm.
        </p>
      </div>

      {loading ? (
        <p className="muted">Đang tải danh sách xóm…</p>
      ) : error ? (
        <p className="error">{error}</p>
      ) : spaces === null || spaces.length === 0 ? (
        <p className="muted">Bạn chưa tham gia xóm nào.</p>
      ) : (
        <div className="stack" style={{ gap: "var(--xom-space-3)" }}>
          {spaces.map((item) => (
            <SpaceCard
              key={item.space.spaceId}
              space={item.space}
              initialSettings={item.memberSettings}
              onSettingSaved={(newSettings) => {
                setSpaces((prev) =>
                  prev
                    ? prev.map((it) =>
                        it.space.spaceId === item.space.spaceId
                          ? { ...it, memberSettings: newSettings }
                          : it,
                      )
                    : null,
                );
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
