"use client";

import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError, api, type MeDto } from "#src/lib/api.ts";

interface AuthValue {
  /** undefined = still loading, null = not logged in */
  me: MeDto | null | undefined;
  setMe: (me: MeDto | null) => void;
  logout: () => Promise<void>;
  toast: (node: ReactNode) => void;
}

const Ctx = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<MeDto | null | undefined>(undefined);
  const [toastNode, setToastNode] = useState<ReactNode>(null);

  useEffect(() => {
    api
      .me()
      .then(setMe)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) setMe(null);
        else setMe(null);
      });
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setMe(null);
      setToastNode(null);
      router.push("/login");
    }
  }, [router]);

  const toast = useCallback((node: ReactNode) => setToastNode(node), []);
  const value = useMemo(() => ({ me, setMe, logout, toast }), [me, logout, toast]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {toastNode ? (
        <div className="toast" role="status">
          <span>{toastNode}</span>
          <button type="button" onClick={() => setToastNode(null)}>
            Đóng
          </button>
        </div>
      ) : null}
    </Ctx.Provider>
  );
}

/** Redirects to /login (remembering where we were) when nobody is logged in. Returns the user once known. */
export function useRequireMe(): MeDto | null {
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
