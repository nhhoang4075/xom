"use client";

import { DisplayName, type Me, type UpdateMeRequest } from "@xom/protocol";
import { Button, Card, Field } from "@xom/ui";
import { type SubmitEvent, useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import page from "#src/components/page.module.css";
import { useHandleStatus } from "#src/hooks/use-handle-status.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import type { HandleStatus } from "#src/lib/onboarding.ts";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./name-step.module.css";

const FORMAT = "3-30 ký tự, gồm chữ thường, số và dấu gạch dưới.";
const TAKEN = "Tên người dùng này đã có người dùng.";

function hintFor(status: HandleStatus, handle: string): string {
  if (status === "checking") return "Đang kiểm tra…";
  if (status === "free") return `@${handle} dùng được`;
  return FORMAT;
}

export function NameStep({ me, onDone }: { me: Me; onDone: () => void }) {
  const { setMe } = useAuth();
  const [displayName, setDisplayName] = useState(me.displayName);
  const [handle, setHandle] = useState(me.handle);
  const [refused, setRefused] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = useHandleStatus(handle, me.handle);
  const name = DisplayName.safeParse(displayName);
  const taken = status === "taken" || refused === handle;
  const blocked = !name.success || taken || status === "invalid" || status === "checking";

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked || saving) return;
    const patch: UpdateMeRequest = {};
    if (name.data !== me.displayName) patch.displayName = name.data;
    if (handle !== me.handle) patch.handle = handle;
    setSaving(true);
    setError(null);
    try {
      if (Object.keys(patch).length > 0) setMe(await api.updateMe(patch));
      onDone();
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "handle_taken") setRefused(handle);
      else setError(cause instanceof ApiError ? cause.message : "Không lưu được tên.");
      setSaving(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <Card className={styles.card}>
        <h1 className={page.title2xl}>Bạn tên gì?</h1>
        <Field
          label="Tên hiển thị"
          autoComplete="name"
          required
          maxLength={50}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
        <div aria-live="polite">
          <Field
            label="Tên người dùng (@handle)"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={30}
            value={handle}
            hint={taken || status === "invalid" ? undefined : hintFor(status, handle)}
            error={taken ? TAKEN : status === "invalid" ? FORMAT : undefined}
            onChange={(event) => setHandle(event.target.value.toLowerCase())}
          />
        </div>
        {error ? <FormError>{error}</FormError> : null}
      </Card>
      <div className={styles.actions}>
        <Button type="submit" variant="primary" disabled={blocked} loading={saving} loadingLabel="Đang lưu…">
          Tiếp tục
        </Button>
      </div>
    </form>
  );
}
