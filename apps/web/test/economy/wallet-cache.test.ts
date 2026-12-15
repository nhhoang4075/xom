import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import type { Fund, MyWallets } from "@xom/protocol";
import {
  cacheWalletChanged,
  type WalletChangedMessage,
  walletQueryKeys,
} from "#src/lib/economy/wallet-cache.ts";

const spaceId = "0194ef12-9a6b-7b39-ae29-31e62581c26d";
const userId = "0194ef12-9a6b-7b39-ae29-31e62581c26c";

const wallets: MyWallets = { coins: 100, xp: 40, userLevel: 1, nextLevelXp: 100, todayEarnedCoins: 0 };
const fund: Fund = { balance: 3420, totalContributed: 5000, spaceLevel: 2, nextLevelAt: 8000 };

function changed(patch: Partial<WalletChangedMessage>): WalletChangedMessage {
  return {
    type: "wallet:changed",
    owner: "user",
    ownerId: userId,
    currency: "coin",
    balance: 105,
    delta: 5,
    reason: "focus",
    ledgerEntryId: "0194ef12-9a6b-7b39-ae29-31e62581c26e",
    t: 1_800_000_000_000,
    ...patch,
  };
}

test("a personal coin change sets the wallet chip balance from the server", () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(walletQueryKeys.mine, wallets);

  cacheWalletChanged(queryClient, spaceId, changed({}));

  expect(queryClient.getQueryData<MyWallets>(walletQueryKeys.mine)?.coins).toBe(105);
  expect(queryClient.getQueryState(walletQueryKeys.mine)?.isInvalidated).toBe(true);
});

test("an XP change refreshes the wallets without touching the coin balance", () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(walletQueryKeys.mine, wallets);

  cacheWalletChanged(queryClient, spaceId, changed({ currency: "xp", balance: 45 }));

  expect(queryClient.getQueryData<MyWallets>(walletQueryKeys.mine)?.coins).toBe(100);
  expect(queryClient.getQueryState(walletQueryKeys.mine)?.isInvalidated).toBe(true);
});

test("a fund change of this xóm sets the fund balance", () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(walletQueryKeys.fund(spaceId), fund);
  queryClient.setQueryData(walletQueryKeys.mine, wallets);

  cacheWalletChanged(
    queryClient,
    spaceId,
    changed({ owner: "space", ownerId: spaceId, balance: 3500, delta: 80 }),
  );

  expect(queryClient.getQueryData<Fund>(walletQueryKeys.fund(spaceId))?.balance).toBe(3500);
  expect(queryClient.getQueryData<MyWallets>(walletQueryKeys.mine)?.coins).toBe(100);
});

test("a fund change of another xóm is ignored", () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(walletQueryKeys.fund(spaceId), fund);

  cacheWalletChanged(queryClient, spaceId, changed({ owner: "space", ownerId: "other-space", balance: 1 }));

  expect(queryClient.getQueryData<Fund>(walletQueryKeys.fund(spaceId))?.balance).toBe(3420);
});
