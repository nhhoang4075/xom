"use client";

import { useQuery } from "@tanstack/react-query";
import { getFurniture } from "@xom/core/catalog/items";
import type { SpaceItem } from "@xom/protocol";
import { Button, EmptyState, Icon, Skeleton } from "@xom/ui";
import { Archive } from "lucide-react";
import { PanelContent } from "#src/app/s/[spaceId]/_components/hud/panel-content.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { ItemCard, ItemGrid } from "./item-card.tsx";
import styles from "./space-item-shop.module.css";
import { storedItemsKey } from "./use-item-placement.ts";

function groupByKind(items: readonly SpaceItem[]): [SpaceItem, number][] {
  const groups = new Map<string, [SpaceItem, number]>();
  for (const item of items) {
    const group = groups.get(item.itemKey);
    if (group) group[1] += 1;
    else groups.set(item.itemKey, [item, 1]);
  }
  return [...groups.values()];
}

export function SpaceStorage({ spaceId, onPick }: { spaceId: string; onPick: (item: SpaceItem) => void }) {
  const stored = useQuery({
    queryKey: storedItemsKey(spaceId),
    queryFn: () => api.storedSpaceItems(spaceId),
  });
  return (
    <PanelContent>
      {stored.isError ? (
        <p className={styles.error} role="alert">
          Không tải được kho đồ
        </p>
      ) : !stored.data ? (
        <Skeleton variant="card" />
      ) : stored.data.items.length === 0 ? (
        <EmptyState illustration={<Icon icon={Archive} />} message="Kho đang trống" />
      ) : (
        <ItemGrid>
          {groupByKind(stored.data.items).map(([item, count]) => (
            <ItemCard
              key={item.itemKey}
              itemKey={item.itemKey}
              name={getFurniture(item.itemKey)?.name ?? "Đồ vật"}
              count={count}
            >
              <Button variant="accent" size="sm" onClick={() => onPick(item)}>
                Đặt
              </Button>
            </ItemCard>
          ))}
        </ItemGrid>
      )}
    </PanelContent>
  );
}
