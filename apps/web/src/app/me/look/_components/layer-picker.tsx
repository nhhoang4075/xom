"use client";

import type { LookLayer } from "@xom/core/catalog/wearables";
import type { Look } from "@xom/protocol";
import { SegmentedControl } from "@xom/ui";
import { useState } from "react";
import { isOptional, stylesOf, withStyle, withVariant } from "#src/lib/look/look-options.ts";
import styles from "./layer-picker.module.css";
import { LookOption } from "./look-option.tsx";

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
      <div className={styles.choices}>
        {layer !== "body" && current && current.variants.length > 1 ? (
          <>
            <h2 className={styles.heading}>Màu sắc</h2>
            <div className={styles.grid}>
              {current.variants.map((variant) => (
                <LookOption
                  key={variant}
                  label={`${current.name}, màu ${variant}`}
                  look={withVariant(look, layer, variant)}
                  selected={look[layer]?.variant === variant}
                  onSelect={onChange}
                />
              ))}
            </div>
            <h2 className={styles.heading}>Kiểu dáng</h2>
          </>
        ) : null}
        <div className={styles.grid}>
          {isOptional(layer) ? (
            <LookOption
              label="Không tóc"
              look={withStyle(look, layer, null)}
              selected={part === null}
              onSelect={onChange}
            />
          ) : null}
          {stylesOf(layer).map((item) => (
            <LookOption
              key={item.itemKey}
              label={item.name}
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
