"use client";

import type { Theme, UserSettings } from "@xom/protocol";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { applyDisplaySettings, applyReducedMotion, applyTheme } from "#src/lib/theme.ts";
import { useAuth } from "#src/providers/auth.tsx";

interface DisplaySettingsContextValue {
  theme: Theme;
  reducedMotion: UserSettings["reducedMotion"];
  updateDisplay: (settings: { theme?: Theme; reducedMotion?: UserSettings["reducedMotion"] }) => void;
}

const DisplaySettingsContext = createContext<DisplaySettingsContextValue | null>(null);

/**
 * Provider quản lý và áp dụng cài đặt hiển thị (chủ đề, giảm chuyển động) lên thẻ `<html>` (spec/10-ui.md §7.2, §8).
 * Tách biệt khỏi AuthProvider để không thêm request vào luồng xác thực; tự động dọn dẹp khi đăng xuất.
 */
export function DisplaySettingsProvider({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  const [theme, setTheme] = useState<Theme>("system");
  const [reducedMotion, setReducedMotion] = useState<UserSettings["reducedMotion"]>("system");

  useEffect(() => {
    if (!me) {
      setTheme("system");
      setReducedMotion("system");
      applyTheme("system");
      applyReducedMotion("system");
      return;
    }

    let active = true;
    api
      .settings()
      .then((s) => {
        if (!active) return;
        setTheme(s.theme);
        setReducedMotion(s.reducedMotion);
        applyDisplaySettings({ theme: s.theme, reducedMotion: s.reducedMotion });
      })
      .catch(() => {
        // Không chặn người dùng nếu tải cài đặt thất bại
      });

    return () => {
      active = false;
    };
  }, [me]);

  const updateDisplay = (patch: { theme?: Theme; reducedMotion?: UserSettings["reducedMotion"] }) => {
    if (patch.theme !== undefined) {
      setTheme(patch.theme);
      applyTheme(patch.theme);
    }
    if (patch.reducedMotion !== undefined) {
      setReducedMotion(patch.reducedMotion);
      applyReducedMotion(patch.reducedMotion);
    }
  };

  return (
    <DisplaySettingsContext.Provider value={{ theme, reducedMotion, updateDisplay }}>
      {children}
    </DisplaySettingsContext.Provider>
  );
}

/** Hook đọc và cập nhật cài đặt hiển thị hiện tại. */
export function useDisplaySettings(): DisplaySettingsContextValue {
  const ctx = useContext(DisplaySettingsContext);
  if (!ctx) {
    throw new Error("useDisplaySettings must be used within DisplaySettingsProvider");
  }
  return ctx;
}
