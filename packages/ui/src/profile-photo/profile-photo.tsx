"use client";

import { useState } from "react";
import { classNames } from "#src/shared/class-names.ts";
import { photoColor, photoInitial, stackPhotos } from "./photo-fallback.ts";
import { type PhotoActivity, type PhotoPresence, PresenceMark } from "./presence-mark.tsx";
import "./profile-photo.css";

export type ProfilePhotoSize = 20 | 24 | 32 | 40 | 64 | 96;

export type ProfilePhotoProps = {
  userId: string;
  name: string;
  src?: string | null;
  size?: ProfilePhotoSize;
  presence?: PhotoPresence;
  activity?: PhotoActivity | null;
  className?: string;
};

export function ProfilePhoto({
  userId,
  name,
  src,
  size = 40,
  presence,
  activity,
  className,
}: ProfilePhotoProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && src !== failedSrc;

  return (
    <span className={classNames("xom-photo", className)} data-size={size}>
      {showImage ? (
        <img
          className="xom-photo-face"
          src={src ?? ""}
          alt={name}
          onError={() => setFailedSrc(src ?? null)}
        />
      ) : (
        <span className="xom-photo-face" data-color={photoColor(userId)} role="img" aria-label={name}>
          {photoInitial(name)}
        </span>
      )}
      {presence ? <PresenceMark presence={presence} activity={activity} /> : null}
    </span>
  );
}

export type ProfilePhotoStackProps = {
  people: readonly Pick<ProfilePhotoProps, "userId" | "name" | "src">[];
  size?: ProfilePhotoSize;
  className?: string;
};

export function ProfilePhotoStack({ people, size = 32, className }: ProfilePhotoStackProps) {
  const { shown, hidden } = stackPhotos(people);
  return (
    <span className={classNames("xom-photo-stack", className)}>
      {shown.map((person) => (
        <ProfilePhoto key={person.userId} {...person} size={size} />
      ))}
      {hidden > 0 ? (
        <span className="xom-photo" data-size={size}>
          <span className="xom-photo-face" data-more="">
            +{hidden}
          </span>
        </span>
      ) : null}
    </span>
  );
}
