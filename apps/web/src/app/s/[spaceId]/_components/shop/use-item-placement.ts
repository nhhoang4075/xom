"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getFurniture } from "@xom/core/catalog/items";
import { TILE_PX } from "@xom/core/sim/map";
import type { Item, SpaceItem } from "@xom/protocol";
import type { WorldView } from "@xom/world-view";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { walletQueryKeys } from "#src/lib/economy/wallet-cache.ts";
import { editableItemAt } from "#src/lib/world/editable-item-at.ts";
import { type PlacementPreview, placementPreviewAt } from "#src/lib/world/item-placement-preview.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { useToast } from "#src/providers/toast.tsx";

export type PlacementTarget = { kind: "buy"; item: Item } | { kind: "move"; spaceItem: SpaceItem };

export function targetName(target: PlacementTarget): string {
  if (target.kind === "buy") return target.item.name;
  return getFurniture(target.spaceItem.itemKey)?.name ?? "đồ vật";
}

const keyOf = (target: PlacementTarget): string =>
  target.kind === "buy" ? target.item.itemKey : target.spaceItem.itemKey;

function failureText(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  switch (error.code) {
    case "insufficient_funds":
      return "Quỹ xóm không đủ Xu";
    case "slot_limit_reached":
      return error.details?.reason === "no_slots" ? "Xóm đã hết ô đặt đồ" : "Xóm đã có đủ số món này";
    case "level_required":
      return "Xóm chưa đủ cấp";
    case "validation_failed":
      return "Không đặt được ở vị trí này";
    case "forbidden":
      return "Chỉ Chủ xóm và Quản lý làm được";
    case "conflict":
      return "Máy quay đang ghi, chưa dời được";
    default:
      return fallback;
  }
}

export function useItemPlacement({
  spaceId,
  templateKey,
  model,
  viewRef,
}: {
  spaceId: string;
  templateKey: string | undefined;
  model: WorldModel;
  viewRef: RefObject<WorldView | null>;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<PlacementTarget | null>(null);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<PlacementPreview | null>(null);
  const attempt = useRef<{ body: string; key: string } | null>(null);

  const show = useCallback(
    (next: PlacementPreview | null) => {
      model.placementPreview = next;
      setPreview(next);
    },
    [model],
  );

  const stop = useCallback(() => {
    setTarget(null);
    model.liftItem(null);
    show(null);
    attempt.current = null;
  }, [model, show]);

  const pick = useCallback(
    (next: PlacementTarget) => {
      show(null);
      model.liftItem(next.kind === "move" ? next.spaceItem.spaceItemId : null);
      setTarget(next);
    },
    [model, show],
  );

  const start = useCallback((item: Item) => pick({ kind: "buy", item }), [pick]);

  const edit = useCallback(
    (on: boolean) => {
      stop();
      model.editingItems = on;
      setEditing(on);
    },
    [model, stop],
  );

  const pinned = preview !== null;
  useEffect(() => {
    if (!target || pinned || templateKey === undefined) return;
    let frame = 0;
    let hovered = "";
    const follow = () => {
      const point = viewRef.current?.pointerWorldPoint() ?? null;
      const tile = point ? `${Math.floor(point.x / TILE_PX)}:${Math.floor(point.y / TILE_PX)}` : "";
      if (tile !== hovered) {
        hovered = tile;
        model.placementPreview = point ? placementPreviewAt(model, templateKey, keyOf(target), point) : null;
      }
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [target, pinned, templateKey, model, viewRef]);

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: walletQueryKeys.fund(spaceId) });
    void queryClient.invalidateQueries({ queryKey: walletQueryKeys.fundLedger(spaceId) });
    void queryClient.invalidateQueries({ queryKey: storedItemsKey(spaceId) });
  }, [queryClient, spaceId]);

  const save = useMutation({
    mutationFn: async ({ target, at }: { target: PlacementTarget; at: PlacementPreview }) => {
      const placement = { tx: at.tx, ty: at.ty, dir: "down" as const };
      if (target.kind === "move") return api.moveSpaceItem(target.spaceItem.spaceItemId, placement);
      const body = { itemKey: target.item.itemKey, placement };
      const text = JSON.stringify(body);
      if (attempt.current?.body !== text) attempt.current = { body: text, key: crypto.randomUUID() };
      const result = await api.buyForSpace(spaceId, body, attempt.current.key);
      return result.outcome === "completed" ? result.spaceItem : null;
    },
    onSuccess: (spaceItem, { target }) => {
      stop();
      if (spaceItem) model.addPlacedItem(spaceItem);
      toast.success(`Đã đặt ${targetName(target)}`);
    },
    onError: (error, { target }) =>
      toast.error(failureText(error, target.kind === "buy" ? "Mua thất bại" : "Không đặt được")),
    onSettled: refresh,
  });

  const store = useMutation({
    mutationFn: (spaceItem: SpaceItem) => api.storeSpaceItem(spaceItem.spaceItemId),
    onSuccess: (_, spaceItem) => {
      stop();
      model.removePlacedItem(spaceItem.spaceItemId);
      toast.success(`Đã cất ${targetName({ kind: "move", spaceItem })} vào kho`);
    },
    onError: (error) => toast.error(failureText(error, "Không cất được")),
    onSettled: refresh,
  });
  const busy = save.isPending || store.isPending;

  const place = useCallback(
    (point: { x: number; y: number }) => {
      if (target && templateKey !== undefined) {
        if (!busy) show(placementPreviewAt(model, templateKey, keyOf(target), point));
        return true;
      }
      if (!editing) return false;
      const hit = editableItemAt([...model.placedPurchases.values()], point);
      if (hit) pick({ kind: "move", spaceItem: hit });
      return true;
    },
    [target, editing, templateKey, model, show, pick, busy],
  );

  useEffect(() => {
    if (!target && !editing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || busy) return;
      if (target) stop();
      else edit(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, editing, stop, edit, busy]);

  useEffect(
    () => () => {
      model.placementPreview = null;
      model.editingItems = false;
      model.liftedItemId = null;
    },
    [model],
  );

  return {
    target,
    editing,
    preview,
    saving: busy,
    start,
    pick,
    edit,
    cancel: stop,
    place,
    store: () => {
      if (target?.kind === "move") store.mutate(target.spaceItem);
    },
    confirm: () => {
      if (target && preview?.valid) save.mutate({ target, at: preview });
    },
  };
}

export const storedItemsKey = (spaceId: string) => ["spaces", spaceId, "items", "stored"] as const;

export type ItemPlacementControl = ReturnType<typeof useItemPlacement>;
