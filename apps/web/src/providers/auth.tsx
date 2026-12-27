"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { Me } from "@xom/protocol";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { notificationQueryKeys } from "#src/lib/notifications/notification-cache.ts";
import { releasePushSubscription } from "#src/lib/push/release-push-subscription.ts";
import { resetAccountDisplaySettings } from "#src/lib/theme.ts";

interface AuthValue {
  me: Me | null | undefined;
  setMe: (me: Me | null) => void;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  const setCurrentUser = useCallback(
    (nextMe: Me | null) => {
      if (me?.userId !== nextMe?.userId) {
        void queryClient.cancelQueries({ queryKey: ["me", "settings"] });
        queryClient.removeQueries({ queryKey: ["me", "settings"] });
        void queryClient.cancelQueries({ queryKey: notificationQueryKeys.root });
        queryClient.removeQueries({ queryKey: notificationQueryKeys.root });
        void queryClient.cancelQueries({ queryKey: ["joinRequests"] });
        queryClient.removeQueries({ queryKey: ["joinRequests"] });
      }
      setMe(nextMe);
    },
    [me, queryClient],
  );

  useEffect(() => {
    api
      .refresh()
      .then((out) => setMe(out?.user ?? null))
      .catch(() => setMe(null));
  }, []);

  useEffect(() => {
    if (me !== null) return;
    resetAccountDisplaySettings();
    void queryClient.cancelQueries({ queryKey: ["me", "settings"] });
    queryClient.removeQueries({ queryKey: ["me", "settings"] });
    void queryClient.cancelQueries({ queryKey: notificationQueryKeys.root });
    queryClient.removeQueries({ queryKey: notificationQueryKeys.root });
  }, [me, queryClient]);

  const logout = useCallback(async () => {
    try {
      await releasePushSubscription();
      await api.logout();
    } finally {
      resetAccountDisplaySettings();
      setCurrentUser(null);
      router.push("/login");
    }
  }, [router, setCurrentUser]);

  const value = useMemo(() => ({ me, setMe: setCurrentUser, logout }), [me, setCurrentUser, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRequireMe(): Me | null {
  const { me } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (me === null) {
      const here = window.location.pathname + window.location.search;
      router.replace(`/login?next=${encodeURIComponent(here)}`);
    }
  }, [me, router]);
  return me ?? null;
}
