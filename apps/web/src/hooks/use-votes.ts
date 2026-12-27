"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getFurniture } from "@xom/core/catalog/items";
import { useEffect, useRef } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { useToast } from "#src/providers/toast.tsx";

const REFRESH_MS = 20_000;

export function useVotes(spaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: walletQueryKeys.votes(spaceId),
    queryFn: () => api.votes(spaceId),
    enabled,
    refetchInterval: REFRESH_MS,
  });
}

export function useBoughtVoteToast(spaceId: string, enabled: boolean) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const votes = useVotes(spaceId, enabled);
  const known = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!votes.data) return;
    const bought = votes.data.items.filter((vote) => vote.bought);
    const before = known.current;
    known.current = new Set(bought.map((vote) => vote.voteId));
    if (!before) return;
    const fresh = bought.filter((vote) => !before.has(vote.voteId));
    for (const vote of fresh) toast.success(`Xóm đã có ${getFurniture(vote.itemKey)?.name ?? vote.itemKey}`);
    if (fresh.length > 0) void queryClient.invalidateQueries({ queryKey: ["spaces", spaceId, "items"] });
  }, [votes.data, toast, queryClient, spaceId]);
}
