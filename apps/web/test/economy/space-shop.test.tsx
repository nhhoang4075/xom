import { describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Fund, Item } from "@xom/protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { SpaceItemShop } from "#src/app/s/[spaceId]/_components/economy/space-item-shop.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import {
  buyState,
  canBuyForSpace,
  purchaseAttempt,
  purchaseFailure,
  shopItems,
  spaceShopQueryKeys,
} from "#src/lib/economy/space-shop.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";

const item = (itemKey: string, name: string, price: number, fn: Item["function"] = null): Item => ({
  itemKey,
  kind: "furniture",
  function: fn,
  name,
  description: "",
  price,
  upgradePrices: [],
  minSpaceLevel: 1,
  footprint: { tw: 1, th: 1 },
  stars: { utility: 0, scenery: 0 },
  priority: "P0",
});
const SOFA = item("sofa", "Sofa", 80);
const PROJECTOR = item("projector", "Máy chiếu", 300, "projector");
const SHELF = item("shelf", "Kệ tài liệu", 150, "shelf");
const fund: Fund = { balance: 100, totalContributed: 0, spaceLevel: 1, nextLevelAt: null };

function render(role: "owner" | "admin" | "member" | "guest") {
  const client = new QueryClient();
  client.setQueryData(spaceShopQueryKeys.catalog, { items: [SOFA, PROJECTOR, SHELF] });
  client.setQueryData(walletQueryKeys.fund("s"), fund);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <SpaceItemShop spaceId="s" myRole={role} onPick={() => {}} />
    </QueryClientProvider>,
  );
}

describe("the Đồ trong xóm tab", () => {
  test("Owner and Admin can buy; an item the fund cannot pay says how much is missing", () => {
    for (const role of ["owner", "admin"] as const) {
      const html = render(role);
      expect(html).toContain('aria-label="Sofa: Mua bằng quỹ"');
      expect(html).toContain("Thiếu 200 Xu");
      expect(html).not.toContain("Kệ tài liệu");
    }
  });

  test("a member and a guest see the items without a buy button", () => {
    for (const role of ["member", "guest"] as const) {
      const html = render(role);
      expect(html).toContain("Sofa");
      expect(html).not.toContain("Mua bằng quỹ");
      expect(html).toContain("Chỉ chủ xóm và quản lý mua được đồ bằng quỹ.");
    }
  });
});

describe("shop rules", () => {
  test("filters functional and decoration items and leaves out what the map cannot show", () => {
    const all = [SOFA, PROJECTOR, SHELF];
    expect(shopItems(all, "all")).toEqual([SOFA, PROJECTOR]);
    expect(shopItems(all, "functional")).toEqual([PROJECTOR]);
    expect(shopItems(all, "decoration")).toEqual([SOFA]);
  });

  test("500 Xu is bought directly, 501 Xu needs a vote", () => {
    const rich = { balance: 1000, spaceLevel: 1 };
    expect(buyState({ price: 500, minSpaceLevel: 1 }, rich).enabled).toBe(true);
    expect(buyState({ price: 501, minSpaceLevel: 1 }, rich)).toEqual({
      enabled: false,
      label: "Mở bình chọn",
    });
    expect(buyState({ price: 80, minSpaceLevel: 2 }, rich)).toEqual({
      enabled: false,
      label: "Cần cấp xóm 2",
    });
    expect(buyState({ price: 80, minSpaceLevel: 1 }, null).enabled).toBe(false);
  });

  test("only staff buy for the space", () => {
    expect([canBuyForSpace("owner"), canBuyForSpace("admin")]).toEqual([true, true]);
    expect([canBuyForSpace("member"), canBuyForSpace("guest"), canBuyForSpace(null)]).toEqual([
      false,
      false,
      false,
    ]);
  });

  test("the same item at the same place keeps its idempotency key, another place gets a new one", () => {
    let n = 0;
    const key = () => `key-${++n}`;
    const at = { tx: 1, ty: 2, dir: "down" };
    const first = purchaseAttempt(null, "sofa", at, key);
    expect(purchaseAttempt(first, "sofa", at, key)).toBe(first);
    expect(purchaseAttempt(first, "sofa", { ...at, dir: "up" }, key).key).toBe("key-2");
  });

  test("a refusal says why and what to do next; an unknown outcome asks to retry", () => {
    const refused = (code: string, reason?: string) =>
      purchaseFailure(new ApiError(409, code, "x", reason ? { reason } : undefined));
    expect(refused("validation_failed", "path")).toEqual({
      message: "Đặt ở đây sẽ chặn lối đi.",
      next: "move",
    });
    expect(refused("slot_limit_reached", "no_slots").next).toBe("stop");
    expect(refused("slot_limit_reached", "limit_zone").next).toBe("move");
    expect(refused("insufficient_funds").next).toBe("stop");
    expect(refused("internal").next).toBe("retry");
    expect(purchaseFailure(new TypeError("fetch failed")).next).toBe("retry");
  });
});
