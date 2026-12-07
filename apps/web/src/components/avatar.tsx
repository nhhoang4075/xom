import { ProfilePhoto, type ProfilePhotoProps } from "@xom/ui";
import { photoUrl } from "#src/lib/photo.ts";

export type AvatarProps = Omit<ProfilePhotoProps, "name" | "src"> & {
  photoKey?: string | null;
  displayName: string;
};

export function Avatar({ photoKey, displayName, ...rest }: AvatarProps) {
  return <ProfilePhoto {...rest} name={displayName} src={photoUrl(photoKey)} />;
}
