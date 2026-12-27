"use client";

import type { Me } from "@xom/protocol";
import { Button, Card, ProfilePhoto } from "@xom/ui";
import { useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { LookFigure } from "#src/components/look-figure.tsx";
import page from "#src/components/page.module.css";
import { PhotoEditor } from "#src/components/photo-editor.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { lookPortrait, PORTRAIT_CROP } from "#src/lib/look/portrait.ts";
import { cropAndCompressAvatar, uploadAvatar } from "#src/lib/photo.ts";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./photo-step.module.css";

export function PhotoStep({ me, onBack, onDone }: { me: Me; onBack: () => void; onDone: () => void }) {
  const { setMe } = useAuth();
  const [locked, setLocked] = useState(false);

  async function savePhoto(photo: { blob: Blob; contentType: "image/webp" | "image/jpeg" }) {
    const photoKey = await uploadAvatar(photo.blob, photo.contentType);
    setMe(await api.updateMe({ photoKey }));
  }

  async function savePortrait() {
    const background = getComputedStyle(document.documentElement).getPropertyValue("--xom-color-bg-subtle");
    const photo = await cropAndCompressAvatar(await lookPortrait(me.look, background));
    URL.revokeObjectURL(photo.previewUrl);
    await savePhoto(photo);
  }

  const portrait = <LookFigure look={me.look} crop={PORTRAIT_CROP} className={styles.figure} />;
  return (
    <>
      <Card className={styles.card}>
        <h1 className={page.title2xl}>Ảnh đại diện</h1>
        <PhotoEditor
          inputLabel="Chọn ảnh đại diện"
          hasPhoto={me.photoKey !== null}
          onLockedChange={setLocked}
          portrait={{ thumbnail: portrait, save: savePortrait }}
          current={
            me.photoKey ? (
              <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={96} />
            ) : (
              portrait
            )
          }
          preview={(url) => (
            <ProfilePhoto userId={me.userId} name="Xem trước ảnh đại diện" src={url} size={96} />
          )}
          onSave={savePhoto}
          onRemove={async () => setMe(await api.updateMe({ photoKey: null }))}
        />
      </Card>
      <div className={page.between}>
        <Button variant="ghost" disabled={locked} onClick={onBack}>
          Quay lại
        </Button>
        <Button variant={me.photoKey ? "primary" : "secondary"} disabled={locked} onClick={onDone}>
          {me.photoKey ? "Hoàn tất" : "Bỏ qua"}
        </Button>
      </div>
    </>
  );
}
