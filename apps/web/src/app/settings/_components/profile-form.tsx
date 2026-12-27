"use client";

import { HANDLE_CHANGE_INTERVAL_MS } from "@xom/core/rules";
import { Button, Field, TextareaField } from "@xom/ui";
import { type SubmitEvent, useEffect, useState } from "react";
import { FormError } from "#src/components/form-message.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./profile-form.module.css";

export function ProfileForm() {
  const { me, setMe } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [bio, setBio] = useState("");
  const [affiliation, setAffiliation] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    setDisplayName(me.displayName);
    setHandle(me.handle);
    setBio(me.bio);
    setAffiliation(me.affiliation ?? "");
    setSkillsText(me.skills.join("\n"));
  }, [me]);

  const handleChangeDate = me?.handleChangedAt
    ? new Date(Date.parse(me.handleChangedAt) + HANDLE_CHANGE_INTERVAL_MS)
    : null;
  const handleChangeDateText = handleChangeDate
    ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "long", timeStyle: "short" }).format(handleChangeDate)
    : null;
  const handleLimitMessage =
    handleChangeDate && handleChangeDate.getTime() > Date.now()
      ? `Tên người dùng chỉ có thể đổi một lần trong 30 ngày. Bạn có thể đổi lại từ ${handleChangeDateText}.`
      : "Tên người dùng chỉ có thể đổi một lần trong 30 ngày.";

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      setMe(
        await api.updateMe({
          displayName: displayName.trim(),
          handle: handle.trim(),
          bio: bio.trim(),
          affiliation: affiliation.trim() || null,
          skills: skillsText
            .split("\n")
            .map((skill) => skill.trim())
            .filter(Boolean),
        }),
      );
      toast.success("Đã lưu hồ sơ");
    } catch (err) {
      if (err instanceof ApiError && err.code === "handle_taken") {
        setError("Tên người dùng này đã có người dùng.");
      } else if (
        err instanceof ApiError &&
        err.code === "rate_limited" &&
        typeof err.details?.retryAt === "string"
      ) {
        const retryAt = new Intl.DateTimeFormat("vi-VN", { dateStyle: "long", timeStyle: "short" }).format(
          new Date(err.details.retryAt),
        );
        setError(`Bạn có thể đổi tên người dùng lại từ ${retryAt}.`);
      } else {
        setError(err instanceof Error ? err.message : "Không lưu được hồ sơ.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      {error ? <FormError>{error}</FormError> : null}
      <Field
        label="Tên hiển thị"
        value={displayName}
        onChange={(e) => setDisplayName(e.target.value)}
        required
        maxLength={50}
      />
      <Field
        label="Tên người dùng (@handle)"
        hint="3-30 ký tự, gồm chữ thường, số và dấu gạch dưới."
        value={handle}
        onChange={(e) => setHandle(e.target.value.toLowerCase())}
        required
        pattern="^[a-z0-9_]{3,30}$"
      />
      <TextareaField
        label="Giới thiệu"
        value={bio}
        onChange={(e) => setBio(e.target.value)}
        rows={3}
        maxLength={280}
      />
      <Field
        label="Trường học / nơi làm việc"
        value={affiliation}
        onChange={(e) => setAffiliation(e.target.value)}
        maxLength={80}
      />
      <TextareaField
        label="Kỹ năng"
        hint="Tối đa 8 kỹ năng, mỗi kỹ năng từ 1 đến 24 ký tự. Nhập mỗi kỹ năng trên một dòng."
        value={skillsText}
        onChange={(e) => setSkillsText(e.target.value)}
        rows={4}
      />
      <p className={styles.handleLimit}>{handleLimitMessage}</p>
      <div className={styles.actions}>
        <Button type="submit" variant="primary" loading={saving} loadingLabel="Đang lưu…">
          Lưu hồ sơ
        </Button>
      </div>
    </form>
  );
}
