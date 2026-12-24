import { Id } from "@xom/protocol";

export function goToHref(spaceId: string, zoneId: string): string {
  return `/s/${encodeURIComponent(spaceId)}?goTo=${encodeURIComponent(zoneId)}`;
}

export function readGoToRoute(href: string): { zoneId: string | null; cleanHref: string } {
  const url = new URL(href, "http://xom.invalid");
  const candidate = url.searchParams.get("goTo");
  url.searchParams.delete("goTo");
  return {
    zoneId: Id.safeParse(candidate).success ? candidate : null,
    cleanHref: `${url.pathname}${url.search}${url.hash}`,
  };
}
