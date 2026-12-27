"use client";

import type { WearableItem } from "@xom/core/catalog/wearables";
import { Button, ConfirmDialog } from "@xom/ui";
import { useState } from "react";
import { XuShortage } from "#src/components/xu-shortage.tsx";
import { useBuyWearable } from "#src/hooks/use-wearable-shop.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { coinsShort, formatCoins } from "#src/lib/look/coins.ts";
import { useToast } from "#src/providers/toast.tsx";

export function BuyAction({ item, coins }: { item: WearableItem; coins: number | null }) {
  const { toast } = useToast();
  const buy = useBuyWearable();
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const price = item.price ?? 0;
  const short = coins === null ? 0 : coinsShort(coins, price);

  async function confirm() {
    if (!idempotencyKey) return;
    try {
      await buy.mutateAsync({ item, idempotencyKey });
      toast.success(`Đã mua ${item.name}`);
    } catch (error) {
      if (error instanceof ApiError && error.code === "insufficient_funds") toast.error("Không đủ Xu");
      else if (!(error instanceof ApiError && error.code === "conflict")) toast.error("Mua thất bại");
    } finally {
      setIdempotencyKey(null);
    }
  }

  return (
    <>
      <Button variant="accent" disabled={short > 0} onClick={() => setIdempotencyKey(crypto.randomUUID())}>
        {short > 0 ? <XuShortage short={short} /> : `Mua ${formatCoins(price)} Xu`}
      </Button>
      <ConfirmDialog
        open={idempotencyKey !== null}
        onOpenChange={(open) => {
          if (!open && !buy.isPending) setIdempotencyKey(null);
        }}
        title={`Bạn đồng ý bỏ ra ${formatCoins(price)} Xu?`}
        description={
          coins === null ? "Không hoàn lại." : `Còn ${formatCoins(coins - price)} Xu. Không hoàn lại.`
        }
        confirmLabel="Mua"
        cancelLabel="Để sau"
        loading={buy.isPending}
        onConfirm={() => void confirm()}
      />
    </>
  );
}
