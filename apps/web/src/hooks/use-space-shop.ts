"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SpacePurchaseRequest } from "@xom/protocol";
import { api } from "#src/lib/api/endpoints.ts";
import { spaceShopQueryKeys } from "#src/lib/economy/space-shop.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";

export function useFurnitureCatalog() {
  return useQuery({ queryKey: spaceShopQueryKeys.catalog, queryFn: api.furniture });
}

export function useSpaceItems(spaceId: string) {
  return useQuery({
    queryKey: spaceShopQueryKeys.placed(spaceId),
    queryFn: () => api.spaceItems(spaceId),
  });
}

export function useBuySpaceItem(spaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: { body: SpacePurchaseRequest; idempotencyKey: string }) =>
      api.buySpaceItem(spaceId, body, idempotencyKey),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: walletQueryKeys.fund(spaceId) }),
        queryClient.invalidateQueries({ queryKey: walletQueryKeys.fundLedger(spaceId) }),
        queryClient.invalidateQueries({ queryKey: spaceShopQueryKeys.placed(spaceId) }),
      ]),
  });
}
