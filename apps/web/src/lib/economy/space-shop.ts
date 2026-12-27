import { can, requiresVote } from "@xom/core/rules";
import type { PlacementFailure } from "@xom/core/rules/item-placement";
import type { Item, Space } from "@xom/protocol";
import { spaceItemArtOf } from "@xom/world-view/space-items";
import { ApiError } from "#src/lib/api/client.ts";
import { coinsShort, formatCoins } from "#src/lib/look/coins.ts";

export type ShopFilter = "all" | "functional" | "decoration";

export const spaceShopQueryKeys = {
  catalog: ["items", "furniture"] as const,
  placed: (spaceId: string) => ["spaces", spaceId, "items"] as const,
};

export function shopItems(items: readonly Item[], filter: ShopFilter): Item[] {
  return items.filter(
    (item) =>
      spaceItemArtOf(item.itemKey) !== undefined &&
      (filter === "all" || (item.function !== null) === (filter === "functional")),
  );
}

export function canBuyForSpace(role: Space["myRole"]): boolean {
  return role !== null && can(role, "fund.purchase", { price: 0 });
}

export type BuyState = { enabled: boolean; label: string };

export function buyState(
  item: Pick<Item, "price" | "minSpaceLevel">,
  fund: { balance: number; spaceLevel: number } | null,
): BuyState {
  if (requiresVote(item.price)) return { enabled: false, label: "Mở bình chọn" };
  if (!fund) return { enabled: false, label: "Mua bằng quỹ" };
  if (fund.spaceLevel < item.minSpaceLevel)
    return { enabled: false, label: `Cần cấp xóm ${item.minSpaceLevel}` };
  const short = coinsShort(fund.balance, item.price);
  if (short > 0) return { enabled: false, label: `Thiếu ${formatCoins(short)} Xu` };
  return { enabled: true, label: "Mua bằng quỹ" };
}

const PLACEMENT_MESSAGES: Record<PlacementFailure, string> = {
  direction: "Món này không quay được hướng đó.",
  floor: "Chỗ này không phải nền trống.",
  door: "Chỗ này chắn cửa.",
  overlap: "Chỗ này đã có đồ khác.",
  wall: "Món này cần treo trên tường trống.",
  zone: "Món này cần đặt trong một phòng.",
  path: "Đặt ở đây sẽ chặn lối đi.",
};

export function placementMessage(reason: PlacementFailure): string {
  return PLACEMENT_MESSAGES[reason];
}

function isPlacementFailure(reason: unknown): reason is PlacementFailure {
  return typeof reason === "string" && Object.hasOwn(PLACEMENT_MESSAGES, reason);
}

export type PurchaseFailure = { message: string; next: "retry" | "move" | "stop" };

export function purchaseFailure(error: unknown): PurchaseFailure {
  if (!(error instanceof ApiError))
    return { message: "Chưa xác nhận được kết quả. Hãy thử lại ở đúng chỗ này.", next: "retry" };
  const reason = error.details?.reason;
  switch (error.code) {
    case "insufficient_funds":
      return { message: "Quỹ xóm không đủ Xu.", next: "stop" };
    case "level_required":
      return { message: "Xóm chưa đủ cấp để mua món này.", next: "stop" };
    case "vote_required":
      return { message: "Món này cần bình chọn mới mua được.", next: "stop" };
    case "forbidden":
      return { message: "Chỉ chủ xóm và quản lý mua được đồ bằng quỹ.", next: "stop" };
    case "not_found":
      return { message: "Món này không còn bán.", next: "stop" };
    case "slot_limit_reached":
      if (reason === "limit_zone") return { message: "Phòng này đã có đủ món này.", next: "move" };
      return {
        message: reason === "no_slots" ? "Xóm đã hết chỗ đặt đồ." : "Xóm đã có đủ món này.",
        next: "stop",
      };
    case "validation_failed":
      return {
        message: isPlacementFailure(reason) ? placementMessage(reason) : "Không đặt được ở chỗ này.",
        next: "move",
      };
    default:
      return { message: "Mua chưa thành công. Hãy thử lại ở đúng chỗ này.", next: "retry" };
  }
}

export interface PurchaseAttempt {
  intent: string;
  key: string;
}

export function purchaseAttempt(
  pending: PurchaseAttempt | null,
  itemKey: string,
  at: { tx: number; ty: number; dir: string },
  makeKey: () => string,
): PurchaseAttempt {
  const intent = `${itemKey}:${at.tx}:${at.ty}:${at.dir}`;
  return pending?.intent === intent ? pending : { intent, key: makeKey() };
}
