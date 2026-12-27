export function leavesSpace(href: string, currentUrl: string, spaceId: string): boolean {
  const current = new URL(currentUrl);
  const next = new URL(href, current);
  return next.origin === current.origin && next.pathname !== `/s/${spaceId}`;
}
