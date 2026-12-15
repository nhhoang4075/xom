import type { QueryClient } from "@tanstack/react-query";
import type { Fund, MyWallets, ServerMessage } from "@xom/protocol";

export type WalletChangedMessage = Extract<ServerMessage, { type: "wallet:changed" }>;

export const walletQueryKeys = {
  mine: ["me", "wallets"] as const,
  fund: (spaceId: string) => ["spaces", spaceId, "fund"] as const,
};

export function cacheWalletChanged(
  queryClient: QueryClient,
  spaceId: string,
  message: WalletChangedMessage,
): void {
  if (message.currency !== "coin") {
    if (message.owner === "user") void queryClient.invalidateQueries({ queryKey: walletQueryKeys.mine });
    return;
  }
  if (message.owner === "user") {
    queryClient.setQueryData<MyWallets>(walletQueryKeys.mine, (current) =>
      current ? { ...current, coins: message.balance } : current,
    );
    void queryClient.invalidateQueries({ queryKey: walletQueryKeys.mine });
    return;
  }
  if (message.ownerId !== spaceId) return;
  const key = walletQueryKeys.fund(spaceId);
  queryClient.setQueryData<Fund>(key, (current) =>
    current ? { ...current, balance: message.balance } : current,
  );
  void queryClient.invalidateQueries({ queryKey: key });
}
