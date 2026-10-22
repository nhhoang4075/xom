"use client";

import type { MemberSettings, Space } from "@xom/protocol";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type SubmitEvent, useEffect, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { inviteCodeFrom } from "#src/lib/paths.ts";
import { useAuth, useRequireMe } from "#src/providers/auth.tsx";

interface MySpaceItem {
  space: Space;
  memberSettings: MemberSettings;
}

/** Trang chủ `/` sau khi đăng nhập: danh sách xóm của tôi (`GET /me/spaces`), tạo xóm mới (`POST /spaces`) và nhập mã hoặc link lời mời (chuyển sang `/invite/<mã>`). Chưa đăng nhập thì chuyển về `/login`. Bản rút gọn của S7, S8 trong spec/11. */
export default function HomePage() {
  const me = useRequireMe();
  const { logout } = useAuth();
  const router = useRouter();
  const [spaces, setSpaces] = useState<MySpaceItem[] | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    api
      .mySpaces()
      .then((r) => setSpaces(r.items))
      .catch(() => setError("Không tải được danh sách xóm."));
  }, [me]);

  async function create(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const s = await api.createSpace(name.trim());
      router.push(`/s/${s.spaceId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được xóm.");
      setBusy(false);
    }
  }

  function join(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const c = inviteCodeFrom(code);
    if (c) router.push(`/invite/${encodeURIComponent(c)}`);
  }

  if (!me) return <main className="center">Đang tải…</main>;

  return (
    <main className="page stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="row" style={{ gap: "var(--xom-space-3)", alignItems: "center" }}>
          <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={40} />
          <h1 style={{ margin: 0 }}>Xóm của {me.displayName}</h1>
        </div>
        <div className="row">
          <Link href={`/u/${me.handle}`} className="btn">
            Hồ sơ
          </Link>
          <Link href="/settings" className="btn">
            Cài đặt
          </Link>
          <button type="button" className="btn" onClick={() => void logout()}>
            Đăng xuất
          </button>
        </div>
      </div>
      <p className="muted">{me.email}</p>
      {error ? <p className="error">{error}</p> : null}

      <section className="card">
        <h2>Xóm của tôi</h2>
        {spaces === null ? (
          <p className="muted">Đang tải…</p>
        ) : spaces.length === 0 ? (
          <p className="muted">Bạn chưa ở trong xóm nào. Tạo xóm mới hoặc nhập mã mời.</p>
        ) : (
          <ul className="list">
            {spaces.map(({ space: s, memberSettings: ms }) => (
              <li key={s.spaceId}>
                <span>
                  <strong>{s.name}</strong>{" "}
                  {ms?.pinned && (
                    <span
                      className="muted"
                      style={{
                        fontSize: "var(--xom-text-xs)",
                        padding: "1px 6px",
                        borderRadius: "var(--xom-radius-sm)",
                        background: "var(--xom-color-border)",
                        marginRight: "var(--xom-space-1)",
                      }}
                    >
                      Đã ghim
                    </span>
                  )}
                  <span className="muted">· {s.memberCount} thành viên</span>
                </span>
                <Link className="btn" href={`/s/${s.spaceId}`}>
                  Vào xóm
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Tạo xóm</h2>
        <form className="row" onSubmit={create}>
          <input
            type="text"
            required
            minLength={2}
            maxLength={60}
            placeholder="Tên xóm, ví dụ Nhóm CTDL"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn primary" disabled={busy || name.trim().length < 2}>
            Tạo xóm
          </button>
        </form>
      </section>

      <section className="card">
        <h2>Nhập mã mời</h2>
        <form className="row" onSubmit={join}>
          <input
            type="text"
            placeholder="Mã mời hoặc link lời mời"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" className="btn" disabled={!inviteCodeFrom(code)}>
            Tiếp tục
          </button>
        </form>
      </section>
    </main>
  );
}
