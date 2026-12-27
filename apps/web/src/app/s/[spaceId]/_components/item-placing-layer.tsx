"use client";

import { getFurniture } from "@xom/core/catalog/items";
import { type ItemPlacementPosition, itemFootprint } from "@xom/core/rules/item-placement";
import type { Item } from "@xom/protocol";
import { Button, ConfirmDialog } from "@xom/ui";
import type { WorldView } from "@xom/world-view";
import { spaceItemArtOf } from "@xom/world-view/space-items";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { useFundBalance } from "#src/hooks/use-fund.ts";
import { useBuySpaceItem, useSpaceItems } from "#src/hooks/use-space-shop.ts";
import {
  type PurchaseAttempt,
  placementMessage,
  purchaseAttempt,
  purchaseFailure,
} from "#src/lib/economy/space-shop.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import { footprintOnScreen, placingProblem, targetTile } from "#src/lib/world/item-placing.ts";
import type { MapPoint } from "#src/lib/world/map-ping.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { useToast } from "#src/providers/toast.tsx";
import { SpaceItemPicture } from "./economy/space-item-picture.tsx";
import styles from "./item-placing-layer.module.css";

const ART_SCALE = 2;

type Tile = { tx: number; ty: number };

export function ItemPlacingLayer({
  spaceId,
  templateKey,
  item,
  point,
  onPoint,
  onDone,
  model,
  viewRef,
}: {
  spaceId: string;
  templateKey: string;
  item: Item;
  point: MapPoint | null;
  onPoint: (point: MapPoint) => void;
  onDone: () => void;
  model: WorldModel;
  viewRef: RefObject<WorldView | null>;
}) {
  const { toast } = useToast();
  const definition = getFurniture(item.itemKey);
  const art = spaceItemArtOf(item.itemKey);
  const placed = useSpaceItems(spaceId);
  const balance = useFundBalance(spaceId);
  const buy = useBuySpaceItem(spaceId);
  const attempt = useRef<PurchaseAttempt | null>(null);
  const [turned, setTurned] = useState(false);
  const [tile, setTile] = useState<Tile | null>(null);
  const [confirming, setConfirming] = useState(false);
  const ghost = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const dirs = art?.dirs ?? ["down"];
  const dir = dirs[turned ? 1 : 0] ?? "down";
  const position = useMemo<ItemPlacementPosition | null>(() => tile && { ...tile, dir }, [tile, dir]);
  const spaceItems = placed.data?.items;
  const problem = useMemo(() => {
    const map = model.walkMap;
    if (!definition || !position || !spaceItems || !map) return null;
    return placingProblem({ map, templateKey, item: definition, position, spaceItems });
  }, [definition, position, spaceItems, model, templateKey]);
  const ready = point !== null && position !== null && spaceItems !== undefined && problem === null;

  useEffect(() => {
    if (!definition) return;
    let raf = 0;
    let shown: Tile | null = null;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const view = viewRef.current;
      const at = point ?? view?.pointerWorldPoint() ?? null;
      if (at) {
        const next = targetTile(definition, at, templateKey);
        if (next.tx !== shown?.tx || next.ty !== shown.ty) {
          shown = next;
          setTile(next);
        }
      }
      const rect = view?.viewRect();
      const element = ghost.current;
      if (!element || !view || !rect || !shown) return;
      const box = footprintOnScreen(itemFootprint(definition, shown), rect, {
        width: view.canvas.clientWidth,
        height: view.canvas.clientHeight,
      });
      if (!box) return;
      element.style.transform = `translate(${box.left}px, ${box.top}px)`;
      element.style.width = `${box.width}px`;
      element.style.height = `${box.height}px`;
      if (!picture.current || !art) return;
      picture.current.style.scale = String(box.scale);
      picture.current.style.left = `${art.offsetPx * box.scale}px`;
      picture.current.style.bottom = `${art.liftPx * box.scale}px`;
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [definition, art, point, templateKey, viewRef]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      event.stopPropagation();
      onDone();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onDone]);

  function placeAtSelf() {
    const me = model.self;
    if (!me) return;
    const { x, y } = model.positionOf(me, performance.now());
    onPoint({ x, y: y - 1 });
  }

  async function confirm() {
    if (!position || buy.isPending) return;
    attempt.current = purchaseAttempt(attempt.current, item.itemKey, position, () => crypto.randomUUID());
    try {
      await buy.mutateAsync({
        body: { itemKey: item.itemKey, placement: position },
        idempotencyKey: attempt.current.key,
      });
      toast.success(`Đã mua ${item.name}`);
      onDone();
    } catch (error) {
      const failure = purchaseFailure(error);
      toast.error(failure.message);
      setConfirming(false);
      if (failure.next !== "retry") attempt.current = null;
      if (failure.next === "stop") onDone();
    }
  }

  const status = placed.isError
    ? "Không tải được đồ đang có trong xóm."
    : problem === "unavailable"
      ? "Bản đồ này chưa đặt được đồ."
      : problem
        ? placementMessage(problem)
        : ready
          ? "Đặt được ở đây."
          : "Bấm lên bản đồ để chọn chỗ đặt.";

  return (
    <div className={styles.layer}>
      <div
        ref={ghost}
        className={styles.ghost}
        hidden={tile === null}
        data-blocked={problem !== null || undefined}
        aria-hidden="true"
      >
        <div ref={picture} className={styles.picture}>
          <SpaceItemPicture itemKey={item.itemKey} dir={dir} pixel={ART_SCALE} />
        </div>
      </div>
      <section className={styles.bar} aria-label={`Đặt ${item.name}`}>
        <p className={styles.text}>
          <strong>Đặt {item.name}</strong>
          <span role="status">{status}</span>
        </p>
        <div className={styles.actions}>
          <Button size="sm" onClick={onDone}>
            Huỷ
          </Button>
          {placed.isError ? (
            <Button size="sm" onClick={() => void placed.refetch()}>
              Thử lại
            </Button>
          ) : null}
          <Button size="sm" onClick={placeAtSelf}>
            Chỗ tôi đứng
          </Button>
          {dirs.length > 1 ? (
            <Button size="sm" onClick={() => setTurned((value) => !value)}>
              Xoay
            </Button>
          ) : null}
          <Button size="sm" variant="accent" disabled={!ready} onClick={() => setConfirming(true)}>
            Đặt ở đây
          </Button>
        </div>
      </section>
      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!buy.isPending) setConfirming(open);
        }}
        title={`Dùng ${formatCoins(item.price)} Xu từ quỹ xóm để mua ${item.name}?`}
        description={[
          balance === null ? null : `Quỹ còn ${formatCoins(balance - item.price)} Xu.`,
          "Không hoàn lại.",
          item.function === null ? null : "Món này hiện chỉ để trưng bày, chưa dùng được.",
        ]
          .filter((line) => line !== null)
          .join(" ")}
        confirmLabel="Mua bằng quỹ"
        cancelLabel="Để sau"
        loading={buy.isPending}
        onConfirm={() => void confirm()}
      />
    </div>
  );
}
