"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { onSettingsSavedElsewhere } from "#src/lib/account-settings-channel.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { applyAccountDisplaySettings } from "#src/lib/theme.ts";
import { useAuth } from "#src/providers/auth.tsx";

export function DisplaySettingsSync() {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ["me", "settings"],
    queryFn: api.settings,
    enabled: me !== null && me !== undefined,
  });

  useEffect(() => {
    if (settings.data) applyAccountDisplaySettings(settings.data);
  }, [settings.data]);

  useEffect(
    () =>
      onSettingsSavedElsewhere(() => void queryClient.invalidateQueries({ queryKey: ["me", "settings"] })),
    [queryClient],
  );

  return null;
}
