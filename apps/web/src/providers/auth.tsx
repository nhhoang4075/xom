"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { Me } from "@xom/protocol";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { resetAccountDisplaySettings } from "#src/lib/theme.ts";

/** Giá trị mà {@link AuthProvider} chia sẻ cho cả ứng dụng. */
interface AuthValue {
  /** Người đang đăng nhập: `undefined` = đang tải, `null` = chưa đăng nhập. */
  me: Me | null | undefined;
  /** Đặt lại người dùng hiện tại (sau khi đăng nhập hoặc đăng xuất). */
  setMe: (me: Me | null) => void;
  /** Gọi `POST /auth/logout`, xoá người dùng và chuyển về `/login`. */
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

/** Hook lấy trạng thái đăng nhập và các hàm {@link AuthValue}; chỉ dùng được bên trong {@link AuthProvider}. */
export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}

/** Component bao ngoài cả ứng dụng: lúc tải trang gọi `POST /auth/refresh` để lấy AccessToken (giữ trong bộ nhớ) và biết đã đăng nhập chưa, cấp {@link useAuth}. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  const setCurrentUser = useCallback(
    (nextMe: Me | null) => {
      if (me?.userId !== nextMe?.userId) {
        void queryClient.cancelQueries({ queryKey: ["me", "settings"] });
        queryClient.removeQueries({ queryKey: ["me", "settings"] });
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
  }, [me, queryClient]);

  const logout = useCallback(async () => {
    try {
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

/** Hook cho trang cần đăng nhập: nếu chưa đăng nhập thì chuyển sang `/login?next=…` (nhớ trang hiện tại). Trả người dùng khi đã biết, `null` khi đang tải hoặc chưa đăng nhập. */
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
