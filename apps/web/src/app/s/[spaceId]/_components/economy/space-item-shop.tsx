"use client";

import { useQuery } from "@tanstack/react-query";
import type { Item, Space } from "@xom/protocol";
import { Button, EmptyState, Icon, SegmentedControl, Skeleton } from "@xom/ui";
import { spaceItemArtOf } from "@xom/world-view/space-items";
import { ShoppingBag } from "lucide-react";
import { useState } from "react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { useFurnitureCatalog } from "#src/hooks/use-space-shop.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { buyState, canBuyForSpace, type ShopFilter, shopItems } from "#src/lib/economy/space-shop.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import { SpaceItemPicture } from "./space-item-picture.tsx";
import styles from "./space-item-shop.module.css";

const PICTURE_PX = 64;

function wholePixel(itemKey: string): number {
  const frame = spaceItemArtOf(itemKey)?.frame ?? { w: PICTURE_PX, h: PICTURE_PX };
  return Math.max(1, Math.floor(PICTURE_PX / Math.max(frame.w, frame.h)));
}

export function SpaceItemShop({
  spaceId,
  myRole,
  onPick,
}: {
  spaceId: string;
  myRole: Space["myRole"];
  onPick: (item: Item) => void;
}) {
  const [filter, setFilter] = useState<ShopFilter>("all");
  const catalog = useFurnitureCatalog();
  const fund = useQuery({ queryKey: walletQueryKeys.fund(spaceId), queryFn: () => api.fund(spaceId) });
  const buyer = canBuyForSpace(myRole);
  const items = shopItems(catalog.data?.items ?? [], filter);

  return (
    <section className={styles.shop} aria-label="Đồ trong xóm">
      <p className={styles.fund}>
        <span>Quỹ xóm</span>
        <span className={styles.price}>
          <XuCoin size={16} />
          {fund.data ? `${formatCoins(fund.data.balance)} Xu` : "—"}
        </span>
      </p>
      <SegmentedControl<ShopFilter>
        label="Lọc đồ"
        value={filter}
        onValueChange={setFilter}
        options={[
          { value: "all", label: "Tất cả" },
          { value: "functional", label: "Chức năng" },
          { value: "decoration", label: "Trang trí" },
        ]}
      />
      {buyer ? null : <p className={styles.note}>Chỉ chủ xóm và quản lý mua được đồ bằng quỹ.</p>}
      {catalog.isError ? (
        <div className={styles.failed}>
          <p className={styles.error} role="alert">
            Không tải được cửa hàng
          </p>
          <Button onClick={() => void catalog.refetch()}>Thử lại</Button>
        </div>
      ) : catalog.isPending ? (
        <Skeleton variant="card" />
      ) : items.length === 0 ? (
        <EmptyState illustration={<Icon icon={ShoppingBag} size={24} />} message="Chưa có đồ nào" />
      ) : (
        <ul className={styles.list}>
          {items.map((item) => {
            const state = buyState(item, fund.data ?? null);
            return (
              <li key={item.itemKey} className={styles.item}>
                <span className={styles.frame}>
                  <SpaceItemPicture itemKey={item.itemKey} pixel={wholePixel(item.itemKey)} />
                </span>
                <span className={styles.details}>
                  <strong>{item.name}</strong>
                  <span className={styles.kind}>{item.function === null ? "Trang trí" : "Chức năng"}</span>
                  <span className={styles.price}>
                    <XuCoin size={12} />
                    {formatCoins(item.price)} Xu
                  </span>
                </span>
                {buyer ? (
                  <Button
                    size="sm"
                    variant="accent"
                    disabled={!state.enabled}
                    aria-label={`${item.name}: ${state.label}`}
                    onClick={() => onPick(item)}
                  >
                    {state.label}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
