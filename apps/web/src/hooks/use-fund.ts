"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "#src/lib/api/endpoints.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";

export function useFundBalance(spaceId: string): number | null {
  const fund = useQuery({ queryKey: walletQueryKeys.fund(spaceId), queryFn: () => api.fund(spaceId) });
  return fund.data?.balance ?? null;
}
