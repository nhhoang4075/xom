"use client";

import { getWearable, type LookLayer, type WearableItem } from "@xom/core/catalog/wearables";
import type { Look } from "@xom/protocol";
import { SegmentedControl, type SegmentedOptions } from "@xom/ui";
import { type ReactNode, useState } from "react";
import { isOptional, withStyle, withVariant } from "#src/lib/look/look-options.ts";
import { HEAD_CROP } from "#src/lib/look/portrait.ts";
import { ColourSwatches } from "./colour-swatches.tsx";
import styles from "./layer-picker.module.css";
import { LookOption } from "./look-option.tsx";

const CROPS: Record<LookLayer, { top: number; height: number }> = {
  body: HEAD_CROP,
  hair: HEAD_CROP,
  outfit: { top: 8, height: 56 },
};

export function LayerPicker({
  look,
  onChange,
  layers,
  stylesFor,
  withNone = false,
  priced = false,
  bought,
  empty,
}: {
  look: Look;
  onChange: (look: Look) => void;
  layers: SegmentedOptions<LookLayer>;
  stylesFor: (layer: LookLayer) => readonly WearableItem[];
  withNone?: boolean;
  priced?: boolean;
  bought?: ReadonlySet<string>;
  empty?: ReactNode;
}) {
  const [layer, setLayer] = useState<LookLayer>(layers[0].value);
  const [outfitColours, setOutfitColours] = useState<Record<string, string>>({});
  const part = look[layer];
  const current = part ? getWearable(part.itemKey) : undefined;
  const choices = stylesFor(layer);
  const none = withNone && isOptional(layer);

  function change(next: Look) {
    setOutfitColours((known) => ({
      ...known,
      [look.outfit.itemKey]: look.outfit.variant,
      [next.outfit.itemKey]: next.outfit.variant,
    }));
    onChange(next);
  }

  return (
    <div className={styles.picker}>
      <div className={styles.bar}>
        <SegmentedControl<LookLayer>
          label="Lớp diện mạo"
          value={layer}
          onValueChange={setLayer}
          options={layers}
        />
        {layer !== "body" ? (
          <ColourSwatches
            key={layer}
            layer={layer}
            item={current}
            selected={look[layer]?.variant}
            onSelect={(variant) => change(withVariant(look, layer, variant))}
          />
        ) : null}
      </div>
      <div className={styles.choices}>
        {choices.length === 0 && !none ? (
          empty
        ) : (
          <div className={styles.grid}>
            {none ? (
              <LookOption
                label="Không tóc"
                crop={CROPS[layer]}
                look={withStyle(look, layer, null)}
                selected={part === null}
                onSelect={change}
              />
            ) : null}
            {choices.map((item) => (
              <LookOption
                key={item.itemKey}
                label={item.name}
                price={priced ? (item.price ?? 0) : undefined}
                bought={bought?.has(item.itemKey)}
                crop={CROPS[layer]}
                look={withStyle(look, layer, item, outfitColours[item.itemKey])}
                selected={part?.itemKey === item.itemKey}
                onSelect={change}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
