"use client";

import type { UpdateUserSettingsRequest, UserSettings } from "@xom/protocol";
import { deepMerge } from "@xom/protocol";
import Link from "next/link";
import { type SubmitEvent, useEffect, useState } from "react";
import { useOptimisticPatch } from "#src/hooks/use-optimistic-patch.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { setThemeCookie } from "#src/lib/theme.ts";
import { useAuth, useRequireMe } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";
import { AppearanceSection } from "./_components/appearance-section.tsx";
import { DisplaySection } from "./_components/display-section.tsx";
import { FocusSection } from "./_components/focus-section.tsx";
import { PrivacySection } from "./_components/privacy-section.tsx";
import { ProfileSection } from "./_components/profile-section.tsx";
import { SettingsNav, type SettingsTab } from "./_components/settings-nav.tsx";
import { SpaceSection } from "./_components/space-section.tsx";

/** Trang `/settings` (S18): tầng Tài khoản (hồ sơ, giao diện, riêng tư, tập trung, hiển thị), lưu optimistic theo spec/10-ui.md §6.3; tầng Xóm và Thiết bị còn "Sắp có". */
export default function SettingsPage() {
  const me = useRequireMe();
  const { setMe } = useAuth();
  const { toast } = useToast();

  // Active section inside Account settings
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");

  // Profile form state
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [bio, setBio] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Shared optimistic hook (§6.3): PATCH từng phần, nối tiếp; `revision` lấy từ bản server lúc gửi.
  const {
    value: settings,
    update: saveSettingChange,
    isLoading: loadingSettings,
    error: settingsLoadError,
  } = useOptimisticPatch<UserSettings, UpdateUserSettingsRequest>({
    queryKey: ["me", "settings"],
    load: () => api.settings(),
    apply: (base, patch) => deepMerge(base, patch as Record<string, unknown>),
    save: async (patch, server) => {
      const saved = await api.updateSettings({ ...patch, revision: server.revision });
      if (patch.theme !== undefined) setThemeCookie(saved.theme);
      return saved;
    },
    successMessage: "Đã lưu",
  });
  const settingsError = settingsLoadError ? settingsLoadError.message || "Không tải được cài đặt." : null;

  // Initialize profile form when user info is available
  useEffect(() => {
    if (!me) return;
    setDisplayName(me.displayName);
    setHandle(me.handle);
    setBio(me.bio ?? "");
  }, [me]);

  // Save profile info (PATCH /me)
  async function handleProfileSubmit(e: SubmitEvent<HTMLFormElement>) {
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
      toast.success("Đã lưu hồ sơ");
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
        <SettingsNav activeTab={activeTab} onSelect={setActiveTab} />

        {/* Right Column: Setting Content */}
        <section className="card stack">
          {settingsError ? <p className="error">{settingsError}</p> : null}

          {activeTab === "profile" && (
            <ProfileSection
              me={me}
              setMe={setMe}
              toast={toast}
              displayName={displayName}
              setDisplayName={setDisplayName}
              handle={handle}
              setHandle={setHandle}
              bio={bio}
              setBio={setBio}
              saving={profileSaving}
              error={profileError}
              onSubmit={handleProfileSubmit}
            />
          )}
          {activeTab === "appearance" && settings && (
            <AppearanceSection settings={settings} saveSettingChange={saveSettingChange} />
          )}
          {activeTab === "privacy" && settings && (
            <PrivacySection settings={settings} saveSettingChange={saveSettingChange} />
          )}
          {activeTab === "focus" && settings && (
            <FocusSection settings={settings} saveSettingChange={saveSettingChange} />
          )}
          {activeTab === "display" && settings && (
            <DisplaySection settings={settings} saveSettingChange={saveSettingChange} />
          )}
          {activeTab === "spaces" && <SpaceSection />}
        </section>
      </div>
    </main>
  );
}
