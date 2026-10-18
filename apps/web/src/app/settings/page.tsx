"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useAuth, useRequireMe } from "#src/components/auth.tsx";
import { ApiError, api, type UpdateUserSettingsDto, type UserSettingsDto } from "#src/lib/api.ts";

const ALL_TIME_ZONES: string[] = (() => {
  try {
    const list =
      typeof Intl !== "undefined" && typeof Intl.supportedValuesOf === "function"
        ? Intl.supportedValuesOf("timeZone")
        : [];
    const set = new Set(["Asia/Ho_Chi_Minh", ...list]);
    return Array.from(set).sort();
  } catch {
    return [
      "America/Los_Angeles",
      "America/New_York",
      "Asia/Bangkok",
      "Asia/Ho_Chi_Minh",
      "Asia/Seoul",
      "Asia/Singapore",
      "Asia/Tokyo",
      "Europe/London",
      "Europe/Paris",
      "UTC",
    ];
  }
})();

function applyPatch<T extends Record<string, unknown>>(base: T, patch: Record<string, unknown>): T {
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) {
      if (
        v !== null &&
        typeof v === "object" &&
        !Array.isArray(v) &&
        typeof out[k] === "object" &&
        out[k] !== null &&
        !Array.isArray(out[k])
      ) {
        out[k] = applyPatch(out[k] as Record<string, unknown>, v as Record<string, unknown>);
      } else {
        out[k] = v;
      }
    }
  }
  return out as T;
}

export default function SettingsPage() {
  const me = useRequireMe();
  const { toast, setMe } = useAuth();

  // Active section inside Account settings
  const [activeTab, setActiveTab] = useState<"profile" | "appearance" | "privacy" | "focus" | "display">(
    "profile",
  );

  // Profile form state
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [bio, setBio] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Settings state
  const [settings, setSettings] = useState<UserSettingsDto | null>(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const saveQueueRef = useRef(Promise.resolve());

  // Initialize profile form when user info is available
  useEffect(() => {
    if (!me) return;
    setDisplayName(me.displayName);
    setHandle(me.handle);
    setBio(me.bio ?? "");
  }, [me]);

  // Load user settings once
  useEffect(() => {
    api
      .settings()
      .then((s) => {
        setSettings(s);
        setLoadingSettings(false);
      })
      .catch((err) => {
        setSettingsError(err instanceof Error ? err.message : "Không tải được cài đặt.");
        setLoadingSettings(false);
      });
  }, []);

  // Save profile info (PATCH /me)
  async function handleProfileSubmit(e: FormEvent) {
    e.preventDefault();
    if (!me) return;
    setProfileSaving(true);
    setProfileError(null);
    try {
      const updated = await api.updateMe({
        displayName: displayName.trim(),
        handle: handle.trim(),
        bio: bio.trim(),
      });
      setMe(updated);
      toast("Đã lưu hồ sơ");
    } catch (err) {
      if (err instanceof ApiError && err.code === "handle_taken") {
        setProfileError("Tên người dùng này đã có người dùng.");
      } else {
        setProfileError(err instanceof Error ? err.message : "Không lưu được hồ sơ.");
      }
    } finally {
      setProfileSaving(false);
    }
  }

  // Auto-save setting changes sequentially without revision conflicts
  function saveSettingChange(patch: UpdateUserSettingsDto) {
    if (!settings) return;
    setSettings((prev) => (prev ? applyPatch(prev, patch as Record<string, unknown>) : null));

    saveQueueRef.current = saveQueueRef.current.then(async () => {
      try {
        const updated = await api.updateSettings(patch);
        setSettings(updated);
        toast("Đã lưu");
      } catch (err) {
        toast(err instanceof Error ? err.message : "Lỗi khi lưu cài đặt.");
        const fresh = await api.settings().catch(() => null);
        if (fresh) setSettings(fresh);
      }
    });
  }

  const timeZoneOptions =
    settings && !ALL_TIME_ZONES.includes(settings.timeZone)
      ? [settings.timeZone, ...ALL_TIME_ZONES]
      : ALL_TIME_ZONES;

  if (!me || loadingSettings) {
    return <main className="center">Đang tải…</main>;
  }

  return (
    <main className="page stack" style={{ maxWidth: 960 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <div>
          <h1 style={{ marginBottom: "var(--xom-space-1)" }}>Cài đặt tài khoản</h1>
          <p className="muted" style={{ margin: 0, fontSize: "var(--xom-text-sm)" }}>
            Áp dụng trên mọi thiết bị
          </p>
        </div>
        <Link href="/" className="btn">
          ← Về trang chủ
        </Link>
      </div>

      <div className="settings-grid">
        {/* Left Column: 3 Tiers (S18) */}
        <aside className="card stack" style={{ padding: "var(--xom-space-4)" }}>
          <div className="stack" style={{ gap: "var(--xom-space-1)" }}>
            <h2>Tài khoản</h2>
            <button
              type="button"
              className={`btn ${activeTab === "profile" ? "primary" : ""}`}
              style={{ justifyContent: "flex-start", width: "100%" }}
              onClick={() => setActiveTab("profile")}
            >
              Hồ sơ
            </button>
            <button
              type="button"
              className={`btn ${activeTab === "appearance" ? "primary" : ""}`}
              style={{ justifyContent: "flex-start", width: "100%" }}
              onClick={() => setActiveTab("appearance")}
            >
              Giao diện
            </button>
            <button
              type="button"
              className={`btn ${activeTab === "privacy" ? "primary" : ""}`}
              style={{ justifyContent: "flex-start", width: "100%" }}
              onClick={() => setActiveTab("privacy")}
            >
              Riêng tư
            </button>
            <button
              type="button"
              className={`btn ${activeTab === "focus" ? "primary" : ""}`}
              style={{ justifyContent: "flex-start", width: "100%" }}
              onClick={() => setActiveTab("focus")}
            >
              Tập trung
            </button>
            <button
              type="button"
              className={`btn ${activeTab === "display" ? "primary" : ""}`}
              style={{ justifyContent: "flex-start", width: "100%" }}
              onClick={() => setActiveTab("display")}
            >
              Hiển thị
            </button>
          </div>

          <div className="divider" style={{ margin: "var(--xom-space-2) 0" }} />

          <div className="stack" style={{ gap: "var(--xom-space-1)" }}>
            <h2>Xóm</h2>
            <div
              className="muted"
              style={{ fontSize: "var(--xom-text-sm)", padding: "0 var(--xom-space-2)" }}
            >
              Cài đặt trong xóm (Sắp có)
            </div>
          </div>

          <div className="divider" style={{ margin: "var(--xom-space-2) 0" }} />

          <div className="stack" style={{ gap: "var(--xom-space-1)" }}>
            <h2>Thiết bị này</h2>
            <div
              className="muted"
              style={{ fontSize: "var(--xom-text-sm)", padding: "0 var(--xom-space-2)" }}
            >
              Cài đặt thiết bị (Sắp có)
            </div>
          </div>
        </aside>

        {/* Right Column: Setting Content */}
        <section className="card stack">
          {settingsError ? <p className="error">{settingsError}</p> : null}

          {/* TAB: Hồ sơ */}
          {activeTab === "profile" && (
            <form onSubmit={handleProfileSubmit} className="stack">
              <h2
                style={{
                  fontSize: "var(--xom-text-lg)",
                  color: "var(--xom-color-text)",
                  textTransform: "none",
                }}
              >
                Thông tin hồ sơ
              </h2>
              {profileError ? <p className="error">{profileError}</p> : null}

              <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
                <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                  Tên hiển thị
                </span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  maxLength={50}
                />
              </label>

              <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
                <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                  Tên người dùng (@handle)
                </span>
                <input
                  type="text"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value.toLowerCase())}
                  required
                  pattern="^[a-z0-9_]{3,30}$"
                  title="3-30 ký tự, gồm chữ thường, số và dấu gạch dưới"
                />
              </label>

              <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
                <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                  Giới thiệu (tiểu sử)
                </span>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={3}
                  maxLength={280}
                  style={{
                    width: "100%",
                    padding: "var(--xom-space-2) var(--xom-space-3)",
                    borderRadius: "var(--xom-radius-sm)",
                    border: "1px solid var(--xom-color-border-control)",
                    background: "var(--xom-color-surface)",
                    color: "var(--xom-color-text)",
                    font: "inherit",
                  }}
                />
              </label>

              <div className="row" style={{ marginTop: "var(--xom-space-2)" }}>
                <button type="submit" className="btn primary" disabled={profileSaving}>
                  {profileSaving ? "Đang lưu…" : "Lưu hồ sơ"}
                </button>
              </div>
            </form>
          )}

          {/* TAB: Giao diện */}
          {activeTab === "appearance" && settings && (
            <div className="stack">
              <h2
                style={{
                  fontSize: "var(--xom-text-lg)",
                  color: "var(--xom-color-text)",
                  textTransform: "none",
                }}
              >
                Giao diện & Ngôn ngữ
              </h2>

              <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
                <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                  Chủ đề
                </span>
                <select
                  value={settings.theme}
                  onChange={(e) =>
                    void saveSettingChange({ theme: e.target.value as UserSettingsDto["theme"] })
                  }
                  style={{
                    padding: "var(--xom-space-2) var(--xom-space-3)",
                    borderRadius: "var(--xom-radius-sm)",
                    border: "1px solid var(--xom-color-border-control)",
                    background: "var(--xom-color-surface)",
                    color: "var(--xom-color-text)",
                  }}
                >
                  <option value="system">Theo hệ thống</option>
                  <option value="light">Sáng</option>
                  <option value="dark">Tối</option>
                </select>
              </label>

              <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
                <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                  Ngôn ngữ
                </span>
                <select
                  value={settings.locale}
                  onChange={(e) =>
                    void saveSettingChange({ locale: e.target.value as UserSettingsDto["locale"] })
                  }
                  style={{
                    padding: "var(--xom-space-2) var(--xom-space-3)",
                    borderRadius: "var(--xom-radius-sm)",
                    border: "1px solid var(--xom-color-border-control)",
                    background: "var(--xom-color-surface)",
                    color: "var(--xom-color-text)",
                  }}
                >
                  <option value="vi">Tiếng Việt</option>
                  <option value="en">English</option>
                </select>
              </label>

              <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
                <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                  Múi giờ
                </span>
                <select
                  value={settings.timeZone}
                  onChange={(e) => void saveSettingChange({ timeZone: e.target.value })}
                  style={{
                    padding: "var(--xom-space-2) var(--xom-space-3)",
                    borderRadius: "var(--xom-radius-sm)",
                    border: "1px solid var(--xom-color-border-control)",
                    background: "var(--xom-color-surface)",
                    color: "var(--xom-color-text)",
                  }}
                >
                  {timeZoneOptions.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </label>

              <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
                <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                  Giảm chuyển động
                </span>
                <select
                  value={settings.reducedMotion}
                  onChange={(e) =>
                    void saveSettingChange({
                      reducedMotion: e.target.value as UserSettingsDto["reducedMotion"],
                    })
                  }
                  style={{
                    padding: "var(--xom-space-2) var(--xom-space-3)",
                    borderRadius: "var(--xom-radius-sm)",
                    border: "1px solid var(--xom-color-border-control)",
                    background: "var(--xom-color-surface)",
                    color: "var(--xom-color-text)",
                  }}
                >
                  <option value="system">Theo hệ thống</option>
                  <option value="on">Bật (giảm rung lắc, hiệu ứng nhanh)</option>
                  <option value="off">Tắt</option>
                </select>
              </label>
            </div>
          )}

          {/* TAB: Riêng tư */}
          {activeTab === "privacy" && settings && (
            <div className="stack">
              <h2
                style={{
                  fontSize: "var(--xom-text-lg)",
                  color: "var(--xom-color-text)",
                  textTransform: "none",
                }}
              >
                Riêng tư & Trạng thái
              </h2>

              <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
                <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                  Ai có thể nhắn tin riêng cho bạn?
                </span>
                <select
                  value={settings.privacy.dmFrom}
                  onChange={(e) =>
                    void saveSettingChange({
                      privacy: {
                        ...settings.privacy,
                        dmFrom: e.target.value as UserSettingsDto["privacy"]["dmFrom"],
                      },
                    })
                  }
                  style={{
                    padding: "var(--xom-space-2) var(--xom-space-3)",
                    borderRadius: "var(--xom-radius-sm)",
                    border: "1px solid var(--xom-color-border-control)",
                    background: "var(--xom-color-surface)",
                    color: "var(--xom-color-text)",
                  }}
                >
                  <option value="everyone">Mọi người</option>
                  <option value="shared_spaces">Người chung xóm</option>
                  <option value="following">Người tôi theo dõi</option>
                  <option value="nobody">Không ai</option>
                </select>
              </label>

              <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
                <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                  Ai thấy bạn đang trực tuyến?
                </span>
                <select
                  value={settings.privacy.presenceVisibleTo}
                  onChange={(e) =>
                    void saveSettingChange({
                      privacy: {
                        ...settings.privacy,
                        presenceVisibleTo: e.target.value as UserSettingsDto["privacy"]["presenceVisibleTo"],
                      },
                    })
                  }
                  style={{
                    padding: "var(--xom-space-2) var(--xom-space-3)",
                    borderRadius: "var(--xom-radius-sm)",
                    border: "1px solid var(--xom-color-border-control)",
                    background: "var(--xom-color-surface)",
                    color: "var(--xom-color-text)",
                  }}
                >
                  <option value="everyone">Mọi người</option>
                  <option value="shared_spaces">Người chung xóm</option>
                  <option value="nobody">Không ai</option>
                </select>
              </label>

              <label
                className="row"
                style={{ gap: "var(--xom-space-3)", cursor: "pointer", marginTop: "var(--xom-space-2)" }}
              >
                <input
                  type="checkbox"
                  checked={settings.privacy.showFocusing}
                  onChange={(e) =>
                    void saveSettingChange({
                      privacy: {
                        ...settings.privacy,
                        showFocusing: e.target.checked,
                      },
                    })
                  }
                />
                <span>Hiện trạng thái &quot;Đang tập trung&quot; khi bắt đầu phiên</span>
              </label>
            </div>
          )}

          {/* TAB: Tập trung */}
          {activeTab === "focus" && settings && (
            <div className="stack">
              <h2
                style={{
                  fontSize: "var(--xom-text-lg)",
                  color: "var(--xom-color-text)",
                  textTransform: "none",
                }}
              >
                Phiên tập trung
              </h2>

              <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
                <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
                  Nhịp tập trung mặc định
                </span>
                <select
                  value={settings.focus.defaultRhythm}
                  onChange={(e) =>
                    void saveSettingChange({
                      focus: {
                        ...settings.focus,
                        defaultRhythm: e.target.value as UserSettingsDto["focus"]["defaultRhythm"],
                      },
                    })
                  }
                  style={{
                    padding: "var(--xom-space-2) var(--xom-space-3)",
                    borderRadius: "var(--xom-radius-sm)",
                    border: "1px solid var(--xom-color-border-control)",
                    background: "var(--xom-color-surface)",
                    color: "var(--xom-color-text)",
                  }}
                >
                  <option value="free">Tự do</option>
                  <option value="25_5">25/5 (Pomodoro)</option>
                  <option value="50_10">50/10</option>
                </select>
              </label>

              <label className="row" style={{ gap: "var(--xom-space-3)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={settings.focus.checkViaPush}
                  onChange={(e) =>
                    void saveSettingChange({
                      focus: {
                        ...settings.focus,
                        checkViaPush: e.target.checked,
                      },
                    })
                  }
                />
                <span>Cho phép trả lời hỏi thăm tập trung từ thông báo đẩy</span>
              </label>

              <label className="row" style={{ gap: "var(--xom-space-3)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={settings.focus.unmuteOnBreak}
                  onChange={(e) =>
                    void saveSettingChange({
                      focus: {
                        ...settings.focus,
                        unmuteOnBreak: e.target.checked,
                      },
                    })
                  }
                />
                <span>Tự động mở mic trong giờ nghỉ của nhịp chung</span>
              </label>
            </div>
          )}

          {/* TAB: Hiển thị */}
          {activeTab === "display" && settings && (
            <div className="stack">
              <h2
                style={{
                  fontSize: "var(--xom-text-lg)",
                  color: "var(--xom-color-text)",
                  textTransform: "none",
                }}
              >
                Hiển thị trên bản đồ
              </h2>

              <label className="row" style={{ gap: "var(--xom-space-3)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={settings.display.showChatBubbles}
                  onChange={(e) =>
                    void saveSettingChange({
                      display: {
                        ...settings.display,
                        showChatBubbles: e.target.checked,
                      },
                    })
                  }
                />
                <span>Hiện bong bóng chat trên đầu nhân vật</span>
              </label>

              <label className="row" style={{ gap: "var(--xom-space-3)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={settings.display.showNamesAtMidZoom}
                  onChange={(e) =>
                    void saveSettingChange({
                      display: {
                        ...settings.display,
                        showNamesAtMidZoom: e.target.checked,
                      },
                    })
                  }
                />
                <span>Hiện tên nhân vật ở mức zoom vừa</span>
              </label>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
