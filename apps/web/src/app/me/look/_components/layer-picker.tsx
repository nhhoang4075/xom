"use client";

import type { LookLayer } from "@xom/core/catalog/wearables";
import type { Look } from "@xom/protocol";
import { SegmentedControl } from "@xom/ui";
import { useState } from "react";
import { isOptional, stylesOf, withStyle, withVariant } from "#src/lib/look/look-options.ts";
import { ColourSwatches } from "./colour-swatches.tsx";
import styles from "./layer-picker.module.css";
import { LookOption } from "./look-option.tsx";

const HEAD = { top: 8, height: 36 };
const CROPS: Record<LookLayer, { top: number; height: number }> = {
  body: HEAD,
  hair: HEAD,
  outfit: { top: 34, height: 30 },
};

export function LayerPicker({ look, onChange }: { look: Look; onChange: (look: Look) => void }) {
  const [layer, setLayer] = useState<LookLayer>("body");
  const part = look[layer];
  const current = stylesOf(layer).find((item) => item.itemKey === part?.itemKey);

  return (
    <div className={styles.picker}>
      <SegmentedControl<LookLayer>
        label="Lớp diện mạo"
        value={layer}
        onValueChange={setLayer}
        options={[
          { value: "body", label: "Tông da" },
          { value: "hair", label: "Tóc" },
          { value: "outfit", label: "Trang phục" },
        ]}
      />
      {layer !== "body" && current && current.variants.length > 1 ? (
        <ColourSwatches
          layer={layer}
          item={current}
          selected={look[layer]?.variant}
          onSelect={(variant) => onChange(withVariant(look, layer, variant))}
        />
      ) : null}
      <div className={styles.choices}>
        <div className={styles.grid}>
          {isOptional(layer) ? (
            <LookOption
              label="Không tóc"
              crop={CROPS[layer]}
              look={withStyle(look, layer, null)}
              selected={part === null}
              onSelect={onChange}
            />
          ) : null}
          {stylesOf(layer).map((item) => (
            <LookOption
              key={item.itemKey}
              label={item.name}
              crop={CROPS[layer]}
              look={withStyle(look, layer, item)}
              selected={part?.itemKey === item.itemKey}
              onSelect={onChange}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
