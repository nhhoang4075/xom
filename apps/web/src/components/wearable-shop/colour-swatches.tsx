"use client";

import type { WearableItem } from "@xom/core/catalog/wearables";
import { Button, Popover } from "@xom/ui";
import { readSwatch } from "@xom/world-view/look";
import { useEffect, useState } from "react";
import { ASSETS_URL } from "#src/lib/world/assets-url.ts";
import styles from "./colour-swatches.module.css";

function fill([first, second]: readonly string[]): string | undefined {
  if (!first) return undefined;
  return second ? `linear-gradient(135deg, ${first} 50%, ${second} 50%)` : first;
}

export function ColourSwatches({
  layer,
  item,
  selected,
  onSelect,
}: {
  layer: "outfit" | "hair";
  item: WearableItem | undefined;
  selected: string | undefined;
  onSelect: (variant: string) => void;
}) {
  const [fills, setFills] = useState<Record<string, string | undefined>>({});
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let stale = false;
    if (!item) return;
    for (const variant of item.variants)
      void readSwatch(layer, item.itemKey, variant, layer === "outfit" ? 2 : 1, ASSETS_URL).then(
        (colours) => {
          if (!stale) setFills((known) => ({ ...known, [`${item.itemKey}:${variant}`]: fill(colours) }));
        },
      );
    return () => {
      stale = true;
    };
  }, [layer, item]);

  const fillOf = (variant: string | undefined) =>
    item && variant ? fills[`${item.itemKey}:${variant}`] : undefined;
  const empty = !item || item.variants.length === 0;

  return (
    <Popover
      label="Chọn màu"
      className={styles.menu}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="icon" size="md" disabled={empty} aria-label={empty ? "Không có màu" : "Chọn màu"}>
          <span
            className={empty ? styles.none : styles.current}
            style={{ background: fillOf(selected) }}
            aria-hidden="true"
          />
        </Button>
      }
    >
      <div className={styles.grid}>
        {item?.variants.map((variant) => (
          <button
            key={variant}
            type="button"
            className={styles.swatch}
            style={{ background: fillOf(variant) }}
            aria-label={`Màu ${variant}`}
            aria-pressed={selected === variant}
            onClick={() => {
              onSelect(variant);
              setOpen(false);
            }}
          />
        ))}
      </div>
    </Popover>
  );
}
