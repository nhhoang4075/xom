import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Fund, MyWallets } from "@xom/protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { FundChip } from "#src/app/s/[spaceId]/_components/hud/fund-chip.tsx";
import { WalletChip } from "#src/app/s/[spaceId]/_components/hud/wallet-chip.tsx";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";

const spaceId = "0194ef12-9a6b-7b39-ae29-31e62581c26d";

function client(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
}

test("the wallet chip shows the personal Xu balance", () => {
  const queryClient = client();
  const wallets: MyWallets = { coins: 1240, xp: 0, userLevel: 1, nextLevelXp: 100, todayEarnedCoins: 5 };
  queryClient.setQueryData(walletQueryKeys.mine, wallets);

  const html = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <WalletChip />
    </QueryClientProvider>,
  );

  expect(html).toContain("1.240</span>");
  expect(html).toContain('aria-label="Ví Xu: 1.240 Xu"');
});

test("the fund chip shows the fund balance", () => {
  const queryClient = client();
  const fund: Fund = { balance: 3420, totalContributed: 3420, spaceLevel: 1, nextLevelAt: 5000 };
  queryClient.setQueryData(walletQueryKeys.fund(spaceId), fund);

  const html = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <FundChip spaceId={spaceId} />
    </QueryClientProvider>,
  );

  expect(html).toContain("3.420</span>");
  expect(html).toContain('aria-label="Quỹ xóm: 3.420 Xu"');
  expect(html).not.toContain("Quỹ xóm <");
});

test("both chips show a dash before the balance has loaded", () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client()}>
      <WalletChip />
      <FundChip spaceId={spaceId} />
    </QueryClientProvider>,
  );

  expect(html).toContain("—</span>");
  expect(html).toContain('aria-label="Ví Xu"');
});
