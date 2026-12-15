"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { Space } from "@xom/protocol";
import { ProfilePhoto } from "@xom/ui";
import { Avatar } from "#src/components/avatar.tsx";
import { PhotoEditor } from "#src/components/photo-editor.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { uploadSpacePhoto } from "#src/lib/photo.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./space-admin.module.css";

export function SpacePhotoEditor({ space, queryKey }: { space: Space; queryKey: readonly string[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return (
    <div className={styles.surface}>
      <PhotoEditor
        inputLabel="Chọn ảnh xóm"
        hasPhoto={!!space.photoKey}
        current={
          <Avatar userId={space.spaceId} displayName={space.name} photoKey={space.photoKey} size={64} />
        }
        preview={(url) => (
          <ProfilePhoto userId={space.spaceId} name="Xem trước ảnh xóm" src={url} size={64} />
        )}
        onSave={async (photo) => {
          const photoKey = await uploadSpacePhoto(space.spaceId, photo.blob, photo.contentType);
          queryClient.setQueryData(queryKey, await api.updateSpace(space.spaceId, { photoKey }));
          toast.success("Đã cập nhật ảnh xóm");
        }}
        onRemove={async () => {
          queryClient.setQueryData(queryKey, await api.updateSpace(space.spaceId, { photoKey: null }));
          toast.success("Đã gỡ ảnh xóm");
        }}
      />
    </div>
  );
}
