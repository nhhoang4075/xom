"use client";

import { CreateSpaceRequest, SPACE_VISIBILITIES, type Space } from "@xom/protocol";
import { Button, Card, Field, RadioGroup, TextareaField } from "@xom/ui";
import { type SubmitEvent, useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./details-step.module.css";

type Visibility = (typeof SPACE_VISIBILITIES)[number];

const VISIBILITY_LABEL: Record<Visibility, string> = {
  public: "Công khai",
  unlisted: "Chỉ ai có link",
  private: "Riêng tư",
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
      setError(e instanceof ApiError ? e.message : "Không tạo được xóm.");
      setBusy(false);
    }
  }

  return (
    <Card>
      <form className={styles.form} onSubmit={submit}>
        <Field
          label="Tên xóm"
          required
          minLength={2}
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextareaField
          label="Mô tả"
          maxLength={500}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <RadioGroup
          label="Hiển thị"
          options={SPACE_VISIBILITIES.map((value) => ({ value, label: VISIBILITY_LABEL[value] }))}
          value={visibility}
          onValueChange={setVisibility}
        />
        {error ? <FormError>{error}</FormError> : null}
        <div className={styles.actions}>
          <Button variant="ghost" disabled={busy} onClick={onBack}>
            Quay lại
          </Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!valid} loadingLabel="Đang lưu…">
            Tạo xóm
          </Button>
        </div>
      </form>
    </Card>
  );
}
