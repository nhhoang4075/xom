import type { UpdateUserSettingsRequest, UserSettings } from "@xom/protocol";
import { deepMerge } from "@xom/protocol";
import { useOptimisticPatch } from "#src/hooks/use-optimistic-patch.ts";
import { announceSettingsSaved } from "#src/lib/account-settings-channel.ts";
import { api } from "#src/lib/api/endpoints.ts";

export type SaveSettingChange = (patch: UpdateUserSettingsRequest) => void;

export function useAccountSettings() {
  const { value, update, isLoading, error } = useOptimisticPatch<UserSettings, UpdateUserSettingsRequest>({
    queryKey: ["me", "settings"],
    load: () => api.settings(),
    apply: (base, patch) => deepMerge(base, patch as Record<string, unknown>),
    save: async (patch, server) => {
      const saved = await api.updateSettings({ ...patch, revision: server.revision });
      announceSettingsSaved();
      return saved;
    },
    successMessage: "Đã lưu",
  });
  return {
    settings: value,
    save: update as SaveSettingChange,
    isLoading,
    error: error ? error.message || "Không tải được cài đặt." : null,
  };
}
