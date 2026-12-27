"use client";

import type { Look } from "@xom/protocol";
import { Button } from "@xom/ui";
import { useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
import { LayerPicker } from "#src/components/wearable-shop/layer-picker.tsx";
import { ALL_LAYERS } from "#src/components/wearable-shop/look-layers.ts";
import { LookPreview } from "#src/components/wearable-shop/look-preview.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { randomLook, stylesOf } from "#src/lib/look/look-options.ts";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./character-step.module.css";

export function CharacterStep({
  look,
  onChange,
  onBack,
  onDone,
}: {
  look: Look;
  onChange: (look: Look) => void;
  onBack: () => void;
  onDone: () => void;
}) {
  const { setMe } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      setMe(await api.updateLook({ look }));
      onDone();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Lưu diện mạo thất bại");
      setSaving(false);
    }
  }

  return (
    <>
      <h1 className={page.title2xl}>Tạo nhân vật</h1>
      <div className={styles.layout}>
        <LookPreview look={look} onRandom={() => onChange(randomLook())} />
        <div className={styles.panel}>
          <LayerPicker look={look} onChange={onChange} layers={ALL_LAYERS} stylesFor={stylesOf} withNone />
        </div>
      </div>
      {error ? <FormError>{error}</FormError> : null}
      <div className={page.between}>
        <Button variant="ghost" disabled={saving} onClick={onBack}>
          Quay lại
        </Button>
        <Button variant="primary" loading={saving} loadingLabel="Đang lưu…" onClick={() => void save()}>
          Tiếp tục
        </Button>
      </div>
    </>
  );
}
