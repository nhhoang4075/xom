import { Id, type Profile } from "@xom/protocol";

export function buildProfileDirectMessageHref(
  profile: Pick<Profile, "userId" | "sharedSpaces">,
): string | null {
  const sharedSpace = profile.sharedSpaces[0];
  if (!sharedSpace) return null;
  return `/s/${encodeURIComponent(sharedSpace.spaceId)}?dm=${encodeURIComponent(profile.userId)}`;
}

export function readDirectMessageRoute(href: string): {
  userId: string | null;
  hadParameter: boolean;
  cleanHref: string;
} {
  const url = new URL(href, "http://xom.invalid");
  const hadParameter = url.searchParams.has("dm");
  const candidate = url.searchParams.get("dm");
  url.searchParams.delete("dm");
  const userId = candidate && Id.safeParse(candidate).success ? candidate : null;
  const search = url.searchParams.toString();

  return {
    userId,
    hadParameter,
    cleanHref: `${url.pathname}${search ? `?${search}` : ""}${url.hash}`,
  };
}
