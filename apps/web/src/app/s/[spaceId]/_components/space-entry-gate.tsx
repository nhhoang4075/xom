"use client";

import { useParams, usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { deviceSettingsStore } from "#src/lib/media/device-settings.ts";
import { consumePrejoinPass, prejoinReturnPath, prejoinRouteAction } from "#src/lib/prejoin-route.ts";

export function SpaceEntryGate({ children }: { children: ReactNode }) {
  const { spaceId } = useParams<{ spaceId: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const [allowedPath, setAllowedPath] = useState<string | null>(null);
  const activeSpaceId = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || !spaceId) return;
    const spacePath = `/s/${encodeURIComponent(spaceId)}`;
    const isPrejoin = pathname === `${spacePath}/prejoin`;
    const currentTarget = `${pathname}${window.location.search}`;
    const passed = !isPrejoin && consumePrejoinPass(spaceId, currentTarget);
    if (!isPrejoin && activeSpaceId.current === spaceId) {
      setAllowedPath(pathname);
      return;
    }

    const action = prejoinRouteAction(pathname, spacePath, deviceSettingsStore.get().skipPrejoin, passed);

    if (action === "show") {
      setAllowedPath(pathname);
      return;
    }
    if (action === "allow") {
      activeSpaceId.current = spaceId;
      setAllowedPath(pathname);
      return;
    }

    const target = isPrejoin
      ? (prejoinReturnPath(window.location.search, spacePath) ?? spacePath)
      : `${spacePath}/prejoin?returnTo=${encodeURIComponent(currentTarget)}`;
    router.replace(target);
  }, [pathname, router, spaceId]);

  return allowedPath === pathname ? children : null;
}
