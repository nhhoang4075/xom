"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { WearableItem } from "@xom/core/catalog/wearables";
import type { Purchase, UserItem } from "@xom/protocol";
import { useMemo } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";

export const wearableShopQueryKeys = {
  wallets: walletQueryKeys.mine,
  items: ["me", "items"] as const,
};

const NOTHING_OWNED: ReadonlySet<string> = new Set();

export function useMyCoins(): number | null {
  const wallets = useQuery({ queryKey: wearableShopQueryKeys.wallets, queryFn: api.myWallets });
  return wallets.data?.coins ?? null;
}

export function useOwnedWearables(): { owned: ReadonlySet<string>; loaded: boolean } {
  const items = useQuery({ queryKey: wearableShopQueryKeys.items, queryFn: api.myItems });
  const owned = useMemo(
    () => (items.data ? new Set(items.data.items.map((item) => item.itemKey)) : NOTHING_OWNED),
    [items.data],
  );
  return { owned, loaded: items.isSuccess };
}

export function useBuyWearable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      item,
      idempotencyKey,
    }: {
      item: WearableItem;
      idempotencyKey: string;
    }): Promise<Purchase> => api.buyWearable({ itemKey: item.itemKey }, idempotencyKey),
    onSuccess: (purchase) =>
      queryClient.setQueryData<{ items: UserItem[] }>(wearableShopQueryKeys.items, (known) => {
        if (!purchase.userItemId || known?.items.some((item) => item.itemKey === purchase.itemKey))
          return known;
        const bought = {
          userItemId: purchase.userItemId,
          itemKey: purchase.itemKey,
          acquiredAt: purchase.createdAt,
        };
        return { items: [bought, ...(known?.items ?? [])] };
      }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: wearableShopQueryKeys.wallets }),
        queryClient.invalidateQueries({ queryKey: wearableShopQueryKeys.items }),
      ]),
  });
}
