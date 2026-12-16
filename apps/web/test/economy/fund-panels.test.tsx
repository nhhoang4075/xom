import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Fund, LedgerEntry, MyWallets } from "@xom/protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { FundPanel } from "#src/app/s/[spaceId]/_components/economy/fund-panel.tsx";
import { WalletPanel } from "#src/app/s/[spaceId]/_components/economy/wallet-panel.tsx";
import { FundChip } from "#src/app/s/[spaceId]/_components/hud/fund-chip.tsx";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { ToastProvider } from "#src/providers/toast.tsx";

const spaceId = "0194ef12-9a6b-7b39-ae29-31e62581c26d";
const userId = "0194ef12-9a6b-7b39-ae29-31e62581c26e";

const fund: Fund = { balance: 1200, totalContributed: 3250, spaceLevel: 2, nextLevelAt: 5000 };
const wallets: MyWallets = { coins: 450, xp: 25, userLevel: 1, nextLevelXp: 100, todayEarnedCoins: 0 };

function entry(overrides: Partial<LedgerEntry>): LedgerEntry {
  return {
    ledgerEntryId: "0194ef12-9a6b-7b39-ae29-31e62581c300",
    owner: "space",
    ownerId: spaceId,
    currency: "coin",
    delta: 50,
    balanceAfter: 1200,
    reason: "fund_contribution",
    actor: { userId, handle: "an", displayName: "An", photoKey: null },
    ref: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function client(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
}

function wrap(queryClient: QueryClient, node: React.ReactNode): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{node}</ToastProvider>
    </QueryClientProvider>,
  );
}

test("the fund panel shows the balance, the level progress and who contributed", () => {
  const queryClient = client();
  queryClient.setQueryData(walletQueryKeys.fund(spaceId), fund);
  queryClient.setQueryData(walletQueryKeys.fundLedger(spaceId), {
    pages: [{ items: [entry({})], nextCursor: "next" }],
    pageParams: [undefined],
  });

  const html = wrap(queryClient, <FundPanel spaceId={spaceId} myRole="member" visible />);

  expect(html).toContain("1.200 Xu");
  expect(html).toContain("Cấp xóm 2");
  expect(html).toContain("Còn 1.750 Xu để lên cấp 3");
  expect(html).toContain("Góp vào quỹ xóm");
  expect(html).toContain("An");
  expect(html).toContain("+50 Xu");
  expect(html).toContain("Tải thêm");
  expect(html).toContain("<button");
  expect(html.match(/Góp vào quỹ xóm/g)?.length).toBeGreaterThanOrEqual(2);
});

test("a guest sees the fund but not the fund ledger", () => {
  const queryClient = client();
  queryClient.setQueryData(walletQueryKeys.fund(spaceId), fund);

  const html = wrap(queryClient, <FundPanel spaceId={spaceId} myRole="guest" visible />);

  expect(html).toContain("1.200 Xu");
  expect(html).toContain("Chỉ thành viên của xóm mới xem được sổ quỹ.");
  expect(html).not.toContain("Tải thêm");
  expect(html).not.toContain("Góp vào quỹ xóm");
});

test("the wallet panel offers the contribution to members and hides it from guests", () => {
  const queryClient = client();
  queryClient.setQueryData(walletQueryKeys.mine, wallets);
  queryClient.setQueryData(walletQueryKeys.myLedger, {
    items: [entry({ delta: -50, owner: "user", ownerId: userId, reason: "purchase" })],
    nextCursor: null,
  });

  const member = wrap(queryClient, <WalletPanel spaceId={spaceId} myRole="member" visible />);
  const guest = wrap(queryClient, <WalletPanel spaceId={spaceId} myRole="guest" visible />);

  expect(member).toContain("450 Xu");
  expect(member).toContain("Cấp 1");
  expect(member).toContain("Còn 75 điểm kinh nghiệm để lên cấp 2");
  expect(member).toContain("−50 Xu");
  expect(member).toContain("Góp vào quỹ xóm");
  expect(guest).not.toContain("Góp vào quỹ xóm");
});

test("the fund chip opens the panel only when it has a handler", () => {
  const queryClient = client();
  const withoutHandler = wrap(queryClient, <FundChip spaceId={spaceId} />);
  const withHandler = wrap(queryClient, <FundChip spaceId={spaceId} onOpen={() => undefined} />);

  expect(withoutHandler).toContain("disabled");
  expect(withHandler).not.toContain("disabled");
});
