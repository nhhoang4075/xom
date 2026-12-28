"use client";

import { useQuery } from "@tanstack/react-query";
import { getFurniture } from "@xom/core/catalog/items";
import { spaceLevel } from "@xom/core/rules";
import type { PlacementFailure } from "@xom/core/rules/item-placement";
import { Badge, Button, Icon } from "@xom/ui";
import { Archive, Check, type LucideIcon, X } from "lucide-react";
import type { MouseEvent } from "react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import styles from "./placement-bar.module.css";
import { type ItemPlacementControl, storedItemsKey, targetName } from "./use-item-placement.ts";

const BLOCKED_TEXT: Record<PlacementFailure, string> = {
  direction: "Không đặt được theo hướng này",
  floor: "Chỗ này có tường hoặc vật cản",
  door: "Quá gần cửa",
  overlap: "Trùng với đồ khác",
  wall: "Cần đặt sát tường",
  zone: "Chỉ đặt trong phòng họp",
  path: "Sẽ chắn mất lối đi",
};

export function PlacementBar({
  spaceId,
  model,
  placement,
  onOpenStorage,
  onDone,
}: {
  spaceId: string;
  model: WorldModel;
  placement: ItemPlacementControl;
  onOpenStorage: (button: HTMLElement) => void;
  onDone: () => void;
}) {
  if (placement.target) return <ConfirmBar placement={placement} />;
  if (placement.editing)
    return (
      <EditBar
        spaceId={spaceId}
        model={model}
        placement={placement}
        onOpenStorage={onOpenStorage}
        onDone={onDone}
      />
    );
  return null;
}

function BarButton({
  tone,
  icon,
  label,
  count,
  disabled,
  loading,
  onClick,
}: {
  tone: "neutral" | "cancel" | "confirm";
  icon: LucideIcon;
  label: string;
  count?: number;
  disabled?: boolean;
  loading?: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <Button
      variant="secondary"
      size="sm"
      shape="pill"
      className={`${styles.round} ${styles[tone]}`}
      aria-label={label}
      disabled={disabled}
      loading={loading}
      onClick={onClick}
    >
      <Icon icon={icon} />
      {count ? <Badge variant="count" className={styles.count} count={count} /> : null}
    </Button>
  );
}

function ConfirmBar({ placement }: { placement: ItemPlacementControl }) {
  const { target, preview, saving } = placement;
  if (!target) return null;
  const price = target.kind === "buy" ? target.item.price : null;
  const ready =
    price === null ? (
      "Xác nhận đặt đồ vật"
    ) : (
      <>
        Đặt thử, mua {formatCoins(price)} <XuCoin size={14} className={styles.coin} />
        <span className="xom-visually-hidden">Xu</span> từ quỹ
      </>
    );
  const hint = preview && !preview.valid ? BLOCKED_TEXT[preview.blockedBy ?? "floor"] : ready;
  const storable = target.kind === "move" && !target.spaceItem.builtin && !target.spaceItem.stored;
  return (
    <fieldset className={styles.bar} aria-label={`Đặt ${targetName(target)}`}>
      <span className={styles.hint} role="status" data-invalid={preview?.valid === false || undefined}>
        {hint}
      </span>
      {storable ? (
        <BarButton
          tone="neutral"
          icon={Archive}
          label="Cất vào kho"
          disabled={saving}
          onClick={placement.store}
        />
      ) : null}
      <BarButton tone="cancel" icon={X} label="Huỷ" disabled={saving} onClick={placement.cancel} />
      <BarButton
        tone="confirm"
        icon={Check}
        label={price === null ? "Xong" : `Mua ${formatCoins(price)} Xu`}
        disabled={!preview?.valid}
        loading={saving}
        onClick={placement.confirm}
      />
    </fieldset>
  );
}

function EditBar({
  spaceId,
  model,
  placement,
  onOpenStorage,
  onDone,
}: {
  spaceId: string;
  model: WorldModel;
  placement: ItemPlacementControl;
  onOpenStorage: (button: HTMLElement) => void;
  onDone: () => void;
}) {
  const fund = useQuery({ queryKey: walletQueryKeys.fund(spaceId), queryFn: () => api.fund(spaceId) });
  const stored = useQuery({
    queryKey: storedItemsKey(spaceId),
    queryFn: () => api.storedSpaceItems(spaceId),
  });
  const used = [...model.placedPurchases.values()].filter((item) => !item.builtin).length;
  const slots = fund.data ? spaceLevel(fund.data.totalContributed).itemSlots : null;
  return (
    <fieldset className={styles.bar} aria-label="Chỉnh đồ vật">
      <span className={styles.hint} role="status">
        {slots === null ? "Đang chỉnh đồ vật" : `Đang chỉnh đồ vật · Đã sử dụng ${used}/${slots}`}
      </span>
      <BarButton
        tone="neutral"
        icon={Archive}
        label={`Kho đồ, ${stored.data?.items.length ?? 0} món`}
        count={stored.data?.items.length}
        onClick={(event) => onOpenStorage(event.currentTarget)}
      />
      <BarButton
        tone="confirm"
        icon={Check}
        label="Xong"
        onClick={() => {
          placement.edit(false);
          onDone();
        }}
      />
    </fieldset>
  );
}
