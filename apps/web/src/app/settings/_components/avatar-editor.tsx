"use client";

import { ProfilePhoto } from "@xom/ui";
import { Avatar } from "#src/components/avatar.tsx";
import { PhotoEditor } from "#src/components/photo-editor.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { uploadAvatar } from "#src/lib/photo.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";

export function AvatarEditor() {
  const { me, setMe } = useAuth();
  const { toast } = useToast();

  if (!me) return null;

  return (
    <PhotoEditor
      inputLabel="Chọn ảnh đại diện"
      hasPhoto={!!me.photoKey}
      current={<Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={64} />}
      preview={(url) => <ProfilePhoto userId={me.userId} name="Xem trước ảnh đại diện" src={url} size={64} />}
      onSave={async (photo) => {
        const photoKey = await uploadAvatar(photo.blob, photo.contentType);
        setMe(await api.updateMe({ photoKey }));
        toast.success("Đã cập nhật ảnh đại diện");
      }}
      onRemove={async () => {
        setMe(await api.updateMe({ photoKey: null }));
        toast.success("Đã gỡ ảnh đại diện");
      }}
    />
  );
}
