"use client";

import { CreateSpaceRequest, SPACE_VISIBILITIES, type Space } from "@xom/protocol";
import { Button, Card, Field, Icon, TextareaField } from "@xom/ui";
import { Globe, Link2, Lock } from "lucide-react";
import { type SubmitEvent, useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./details-step.module.css";

type Visibility = (typeof SPACE_VISIBILITIES)[number];

const VISIBILITY = {
  public: { label: "Công khai", hint: "Ai cũng có thể tìm và vào xóm từ Khám phá.", icon: Globe },
  unlisted: {
    label: "Giới hạn",
    hint: "Ai có đường dẫn đều vào được. Xóm ẩn khỏi Khám phá.",
    icon: Link2,
  },
  private: { label: "Riêng tư", hint: "Chỉ người được mời mới có thể vào xóm.", icon: Lock },
};

export function DetailsStep({
  templateKey,
  onBack,
  onCreated,
}: {
  templateKey: string;
  onBack: () => void;
  onCreated: (space: Space) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<Visibility>(() =>
    CreateSpaceRequest.shape.visibility.parse(undefined),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = { name, templateKey, visibility, description };
  const valid = CreateSpaceRequest.safeParse(request).success;

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      onCreated(await api.createSpace(CreateSpaceRequest.parse(request)));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không tạo được xóm");
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <Card className={styles.card}>
        <Field
          label="Tên xóm"
          placeholder="Ví dụ: Xưởng thiết kế"
          required
          minLength={2}
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextareaField
          label="Mô tả"
          placeholder="Giới thiệu ngắn về xóm của bạn"
          maxLength={500}
          hint={`${description.length} / 500`}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <fieldset className={styles.options}>
          <legend className={styles.legend}>Ai có thể vào xóm?</legend>
          {SPACE_VISIBILITIES.map((value) => (
            <label key={value} className={styles.option} data-on={visibility === value}>
              <input
                type="radio"
                name="visibility"
                checked={visibility === value}
                onChange={() => setVisibility(value)}
              />
              <span className={page.grow}>
                <span className={styles.label}>{VISIBILITY[value].label}</span>
                <span className={page.subtle}>{VISIBILITY[value].hint}</span>
              </span>
              <Icon icon={VISIBILITY[value].icon} size={16} />
            </label>
          ))}
        </fieldset>
        {error ? <FormError>{error}</FormError> : null}
      </Card>
      <div className={page.between}>
        <Button variant="ghost" disabled={busy} onClick={onBack}>
          Quay lại
        </Button>
        <Button type="submit" variant="primary" loading={busy} disabled={!valid} loadingLabel="Đang lưu…">
          Tạo xóm
        </Button>
      </div>
    </form>
  );
}
