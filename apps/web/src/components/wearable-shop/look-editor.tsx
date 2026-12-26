"use client";

import type { Look } from "@xom/protocol";
import { Button, EmptyState, Icon, Tabs } from "@xom/ui";
import { Backpack, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { useMyCoins, useOwnedWearables } from "#src/hooks/use-wearable-shop.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { formatCoins } from "#src/lib/look/coins.ts";
import {
  collectionStyles,
  randomLook,
  sameLook,
  shopStyles,
  unownedParts,
  wearableStyles,
} from "#src/lib/look/look-options.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";
import { BuyAction } from "./buy-action.tsx";
import { LayerPicker } from "./layer-picker.tsx";
import styles from "./look-editor.module.css";
import { LookPreview } from "./look-preview.tsx";

type EditorTab = "look" | "items" | "shop";

const HAIR = { value: "hair", label: "Tóc" } as const;
const OUTFIT = { value: "outfit", label: "Trang phục" } as const;
const ALL_LAYERS = [{ value: "body", label: "Tông da" }, HAIR, OUTFIT] as const;
const PAID_LAYERS = [HAIR, OUTFIT] as const;

export function LookEditor({ saved, embedded = false }: { saved: Look; embedded?: boolean }) {
  const { setMe } = useAuth();
  const { toast } = useToast();
  const coins = useMyCoins();
  const { owned, loaded } = useOwnedWearables();
  const [tab, setTab] = useState<EditorTab>(embedded ? "shop" : "look");
  const [look, setLook] = useState(saved);
  const [saving, setSaving] = useState(false);
  const changed = !sameLook(look, saved);
  const [missing] = loaded ? unownedParts(look, owned) : [];

  async function save() {
    setSaving(true);
    try {
      setMe(await api.updateLook({ look }));
      toast.success("Đã lưu diện mạo");
    } catch {
      toast.error("Lưu diện mạo thất bại");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.layout} data-embedded={embedded || undefined}>
      {embedded ? <p>Ví của bạn: {coins === null ? "Đang tải…" : `${formatCoins(coins)} Xu`}</p> : null}
      <LookPreview look={look} onRandom={() => setLook(randomLook())} compact={embedded} />
      <div className={styles.panel}>
        <Tabs<EditorTab>
          className={styles.tabs}
          label="Diện mạo và đồ mặc"
          value={tab}
          onValueChange={setTab}
          items={[
            {
              value: "look",
              label: "Diện mạo",
              content: (
                <LayerPicker
                  look={look}
                  onChange={setLook}
                  layers={ALL_LAYERS}
                  stylesFor={(layer) => wearableStyles(layer, owned)}
                  withNone
                />
              ),
            },
            {
              value: "items",
              label: "Bộ sưu tập",
              content: (
                <LayerPicker
                  look={look}
                  onChange={setLook}
                  layers={PAID_LAYERS}
                  stylesFor={(layer) => collectionStyles(layer, owned)}
                  empty={
                    <EmptyState
                      illustration={<Icon icon={Backpack} size={24} />}
                      message="Chưa có đồ nào"
                      action={{ label: "Xem cửa hàng", onClick: () => setTab("shop") }}
                    />
                  }
                />
              ),
            },
            {
              value: "shop",
              label: "Cửa hàng",
              content: (
                <LayerPicker
                  look={look}
                  onChange={setLook}
                  layers={PAID_LAYERS}
                  stylesFor={(layer) => shopStyles(layer, owned)}
                  priced
                  empty={
                    <EmptyState
                      illustration={<Icon icon={ShoppingBag} size={24} />}
                      message="Chưa có đồ nào"
                    />
                  }
                />
              ),
            },
          ]}
        />
        <div className={styles.actions}>
          <Button variant="ghost" disabled={!changed || saving} onClick={() => setLook(saved)}>
            Hoàn tác
          </Button>
          {missing ? null : (
            <Button
              variant="accent"
              disabled={!changed || !loaded}
              loading={saving}
              loadingLabel="Đang lưu…"
              onClick={() => void save()}
            >
              {embedded ? "Mặc ngay" : "Lưu diện mạo"}
            </Button>
          )}
          {missing ? <BuyAction key={missing.itemKey} item={missing} coins={coins} /> : null}
        </div>
      </div>
    </div>
  );
}
