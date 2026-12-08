"use client";

import type { Look } from "@xom/protocol";
import { Button, EmptyState, Icon, Tabs } from "@xom/ui";
import { Backpack, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { randomLook, sameLook } from "#src/lib/look/look-options.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";
import { LayerPicker } from "./layer-picker.tsx";
import styles from "./look-editor.module.css";
import { LookPreview } from "./look-preview.tsx";

export function LookEditor({ saved }: { saved: Look }) {
  const { setMe } = useAuth();
  const { toast } = useToast();
  const [look, setLook] = useState(saved);
  const [saving, setSaving] = useState(false);
  const changed = !sameLook(look, saved);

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
    <div className={styles.layout}>
      <LookPreview look={look} onRandom={() => setLook(randomLook())} />
      <div className={styles.panel}>
        <Tabs
          className={styles.tabs}
          label="Diện mạo và đồ mặc"
          items={[
            { value: "look", label: "Diện mạo", content: <LayerPicker look={look} onChange={setLook} /> },
            {
              value: "items",
              label: "Đồ của tôi",
              content: <EmptyState illustration={<Icon icon={Backpack} size={24} />} message="Sắp có" />,
            },
            {
              value: "shop",
              label: "Cửa hàng đồ mặc",
              content: <EmptyState illustration={<Icon icon={ShoppingBag} size={24} />} message="Sắp có" />,
            },
          ]}
        />
        <div className={styles.actions}>
          <Button variant="ghost" disabled={!changed || saving} onClick={() => setLook(saved)}>
            Hoàn tác
          </Button>
          <Button
            variant="accent"
            disabled={!changed}
            loading={saving}
            loadingLabel="Đang lưu…"
            onClick={() => void save()}
          >
            Lưu diện mạo
          </Button>
        </div>
      </div>
    </div>
  );
}
