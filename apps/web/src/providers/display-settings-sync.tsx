"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { applyAccountDisplaySettings } from "#src/lib/theme.ts";
import { useAuth } from "#src/providers/auth.tsx";

/** Tải và áp cài đặt hiển thị của tài khoản trên mọi trang đã đăng nhập. */
export function DisplaySettingsSync() {
  const { me } = useAuth();
  const settings = useQuery({
    queryKey: ["me", "settings"],
    queryFn: api.settings,
    enabled: me !== null && me !== undefined,
  });

  useEffect(() => {
    if (settings.data) applyAccountDisplaySettings(settings.data);
  }, [settings.data]);

  return null;
}
