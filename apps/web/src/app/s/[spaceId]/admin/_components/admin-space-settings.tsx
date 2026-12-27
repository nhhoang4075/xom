"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type Space, UpdateSpaceRequest } from "@xom/protocol";
import { Button, Field, Select, TextareaField } from "@xom/ui";
import { useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { useToast } from "#src/providers/toast.tsx";
import { AdminSaveError, visibilityLabels } from "./admin-view.tsx";
import styles from "./space-admin.module.css";
import { SpacePhotoEditor } from "./space-photo-editor.tsx";

const visibilityOptions = (["public", "unlisted", "private"] as const).map((value) => ({
  value,
  label: visibilityLabels[value],
}));

const joinPolicyOptions = [
  { value: "open", label: "Vào ngay" },
  { value: "approval", label: "Cần được duyệt" },
] as const;

export function AdminSpaceSettings({ space, queryKey }: { space: Space; queryKey: readonly string[] }) {
  const [draft, setDraft] = useState<UpdateSpaceRequest>({});
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const name = draft.name ?? space.name;
  const description = draft.description ?? space.description;
  const visibility = draft.visibility ?? space.visibility;
  const currentPolicy = space.joinPolicy ?? "open";
  const joinPolicy = draft.joinPolicy ?? currentPolicy;
  const timezone = draft.timezone ?? space.timezone ?? "";
  const input = UpdateSpaceRequest.safeParse({
    ...(name.trim() === space.name ? {} : { name }),
    ...(description === space.description ? {} : { description }),
    ...(visibility === space.visibility ? {} : { visibility }),
    ...(visibility === "private" || joinPolicy === currentPolicy ? {} : { joinPolicy }),
    ...(timezone.trim() && timezone.trim() !== space.timezone ? { timezone: timezone.trim() } : {}),
  });
  const dirty = input.success && Object.keys(input.data).length > 0;
  const save = useMutation({
    mutationFn: (body: UpdateSpaceRequest) => api.updateSpace(space.spaceId, body),
    onSuccess: (updated, saved) => {
      queryClient.setQueryData(queryKey, updated);
      setDraft({});
      toast.success(
        saved.timezone && updated.timezone !== saved.timezone
          ? "Đã lưu. Múi giờ mới áp dụng từ 00:00 theo múi giờ hiện tại."
          : "Đã lưu thông tin xóm",
      );
    },
  });

  return (
    <>
      <SpacePhotoEditor space={space} queryKey={queryKey} />
      <form
        className={`${styles.surface} ${styles.form}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (input.success && dirty && !save.isPending) save.mutate(input.data);
        }}
      >
        <Field
          label="Tên xóm"
          value={name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          minLength={2}
          maxLength={60}
          required
          disabled={save.isPending}
        />
        <TextareaField
          label="Mô tả"
          value={description}
          rows={4}
          maxLength={500}
          onChange={(event) => setDraft({ ...draft, description: event.target.value })}
          disabled={save.isPending}
        />
        <Select
          label="Hiển thị"
          options={visibilityOptions}
          value={visibility}
          onValueChange={(next) => setDraft({ ...draft, visibility: next })}
          hint={visibility === "private" ? "Chỉ người có lời mời mới vào được." : undefined}
          disabled={save.isPending}
        />
        {visibility === "private" ? null : (
          <Select
            label="Cách vào xóm"
            options={joinPolicyOptions}
            value={joinPolicy}
            onValueChange={(next) => setDraft({ ...draft, joinPolicy: next })}
            hint={
              joinPolicy === "approval"
                ? "Chủ xóm hoặc quản lý duyệt từng người. Người có lời mời vào được ngay."
                : undefined
            }
            disabled={save.isPending}
          />
        )}
        {space.myRole === "owner" && (
          <Field
            label="Múi giờ"
            value={timezone}
            onChange={(event) => setDraft({ ...draft, timezone: event.target.value })}
            placeholder="Asia/Ho_Chi_Minh"
            hint="Dùng tên múi giờ IANA. Mỗi ngày đổi được một lần."
            error={
              input.error?.issues.some((issue) => issue.path[0] === "timezone")
                ? "Múi giờ không hợp lệ."
                : undefined
            }
            disabled={save.isPending}
          />
        )}
        <AdminSaveError error={save.error} />
        <div className={styles.actions}>
          <Button type="submit" variant="primary" loading={save.isPending} disabled={!dirty}>
            {save.isPending ? "Đang lưu…" : "Lưu thay đổi"}
          </Button>
        </div>
      </form>
    </>
  );
}
