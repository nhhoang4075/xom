"use client";

import { useQuery } from "@tanstack/react-query";
import { getFurniture } from "@xom/core/catalog/items";
import { placementColliders } from "@xom/core/rules/item-placement";
import { requiresVote } from "@xom/core/rules/purchase";
import type { Item, Space } from "@xom/protocol";
import { Button, ConfirmDialog, EmptyState, Icon, Skeleton } from "@xom/ui";
import { PackageOpen } from "lucide-react";
import { useState } from "react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { XuShortage } from "#src/components/xu-shortage.tsx";
import { useVotes } from "#src/hooks/use-votes.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { coinsShort, formatCoins } from "#src/lib/look/coins.ts";
import { ItemCard, ItemGrid } from "./item-card.tsx";
import { ItemConditions } from "./item-conditions.tsx";
import styles from "./space-item-shop.module.css";
import { VoteOpenDialog } from "./vote-open-dialog.tsx";

type Filter = "all" | "function" | "decoration";

const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "function", label: "Công dụng" },
  { value: "decoration", label: "Trang trí" },
];

function isPlaceable(item: Item): boolean {
  const definition = getFurniture(item.itemKey);
  return definition !== undefined && placementColliders(definition) !== undefined;
}

export function SpaceItemShop({
  spaceId,
  myRole,
  onBuy,
  onShowVotes,
}: {
  spaceId: string;
  myRole: Space["myRole"];
  onBuy: (item: Item) => void;
  onShowVotes: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [chosen, setChosen] = useState<Item | null>(null);
  const catalog = useQuery({ queryKey: ["items", "furniture"], queryFn: api.furniture });
  const fund = useQuery({ queryKey: walletQueryKeys.fund(spaceId), queryFn: () => api.fund(spaceId) });
  const canBuy = myRole === "owner" || myRole === "admin";
  const member = canBuy || myRole === "member";
  const votes = useVotes(spaceId, member);
  const [proposed, setProposed] = useState<Item | null>(null);

  if (catalog.isError || fund.isError)
    return (
      <p className={styles.error} role="alert">
        Không tải được cửa hàng
      </p>
    );
  if (!catalog.data || !fund.data) return <Skeleton variant="card" />;

  const items = catalog.data.items.filter(
    (item) => isPlaceable(item) && (filter === "all" || (filter === "function") === (item.function !== null)),
  );
  const { balance, spaceLevel } = fund.data;
  const pending = new Set(
    (votes.data?.items ?? [])
      .filter((vote) => vote.state === "open" || (vote.state === "passed" && !vote.bought))
      .map((vote) => vote.itemKey),
  );

  return (
    <div className={styles.shop}>
      {canBuy ? null : <span className={styles.note}>Chỉ Chủ xóm và Quản lý mua được</span>}
      <fieldset className={styles.filters} aria-label="Loại đồ">
        {FILTERS.map(({ value, label }) => (
          <Button
            key={value}
            variant="ghost"
            size="sm"
            shape="pill"
            className={styles.filter}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
          </Button>
        ))}
      </fieldset>
      {items.length === 0 ? (
        <EmptyState illustration={<Icon icon={PackageOpen} />} message="Chưa có món nào" />
      ) : (
        <ItemGrid>
          {items.map((item) => {
            const short = coinsShort(balance, item.price);
            const locked = item.minSpaceLevel > spaceLevel;
            return (
              <ItemCard key={item.itemKey} itemKey={item.itemKey} name={item.name}>
                <span className={styles.note}>{item.function === null ? "Trang trí" : "Công dụng"}</span>
                <ItemConditions itemKey={item.itemKey} />
                <span className={styles.price}>
                  <XuCoin size={14} />
                  {formatCoins(item.price)} Xu
                </span>
                {requiresVote(item.price ?? 0) ? (
                  member ? (
                    <Button
                      variant="accent"
                      size="sm"
                      disabled={locked}
                      onClick={() => (pending.has(item.itemKey) ? onShowVotes() : setProposed(item))}
                    >
                      {locked
                        ? `Cần cấp ${item.minSpaceLevel}`
                        : pending.has(item.itemKey)
                          ? "Xem bình chọn"
                          : "Mở bình chọn"}
                    </Button>
                  ) : null
                ) : canBuy ? (
                  <Button
                    variant="accent"
                    size="sm"
                    disabled={short > 0 || locked}
                    onClick={() => setChosen(item)}
                  >
                    {locked ? (
                      `Cần cấp ${item.minSpaceLevel}`
                    ) : short > 0 ? (
                      <XuShortage short={short} />
                    ) : (
                      "Mua bằng quỹ"
                    )}
                  </Button>
                ) : null}
              </ItemCard>
            );
          })}
        </ItemGrid>
      )}
      <VoteOpenDialog
        spaceId={spaceId}
        item={proposed}
        onClose={() => setProposed(null)}
        onOpened={onShowVotes}
      />
      <ConfirmDialog
        open={chosen !== null}
        onOpenChange={(open) => {
          if (!open) setChosen(null);
        }}
        title={chosen ? `Mua ${chosen.name} bằng ${formatCoins(chosen.price)} Xu từ quỹ?` : ""}
        description="Lựa chọn vị trí đặt đồ vật phù hợp"
        confirmLabel="Đồng ý"
        cancelLabel="Huỷ"
        onConfirm={() => {
          if (chosen) onBuy(chosen);
          setChosen(null);
        }}
      />
    </div>
  );
}
