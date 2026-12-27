"use client";

import { useQuery } from "@tanstack/react-query";
import { Handle } from "@xom/protocol";
import { useEffect, useState } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { type HandleStatus, handleStatus } from "#src/lib/onboarding.ts";

export const HANDLE_CHECK_DELAY_MS = 300;

async function findOwner(handle: string): Promise<"none" | "someone"> {
  try {
    await api.profile(handle);
    return "someone";
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return "none";
    throw error;
  }
}

export function useHandleStatus(handle: string, current: string): HandleStatus {
  const [checked, setChecked] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setChecked(handle), HANDLE_CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [handle]);

  const owner = useQuery({
    queryKey: ["handle-owner", checked],
    queryFn: () => findOwner(checked ?? ""),
    enabled: checked !== null && checked !== current && Handle.safeParse(checked).success,
    staleTime: 0,
    retry: false,
  });

  return handleStatus({
    handle,
    current,
    checked,
    owner: owner.isFetching ? undefined : owner.isError ? "unknown" : owner.data,
  });
}
