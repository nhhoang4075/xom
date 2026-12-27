export type PrejoinRouteAction = "allow" | "check" | "show" | "skip";

const passedRoutes = new Set<string>();

function routeKey(spaceId: string, target: string): string {
  return `${spaceId}\u0000${target}`;
}

export function markPrejoinPassed(spaceId: string, target: string): void {
  passedRoutes.add(routeKey(spaceId, target));
}

export function consumePrejoinPass(spaceId: string, target: string): boolean {
  const key = routeKey(spaceId, target);
  const passed = passedRoutes.has(key);
  passedRoutes.delete(key);
  return passed;
}

export function prejoinRouteAction(
  pathname: string,
  spacePath: string,
  skipPrejoin: boolean,
  passed: boolean,
): PrejoinRouteAction {
  if (pathname === `${spacePath}/prejoin`) return skipPrejoin ? "skip" : "show";
  return skipPrejoin || passed ? "allow" : "check";
}

export function prejoinReturnPath(search: string, spacePath: string): string | null {
  const value = new URLSearchParams(search).get("returnTo");
  if (!value?.startsWith("/") || value.startsWith("//")) return null;

  try {
    const target = new URL(value, "https://xom.invalid");
    const space = new URL(spacePath, "https://xom.invalid");
    if (target.origin !== space.origin) return null;
    if (target.pathname === `${spacePath}/prejoin`) return null;
    if (target.pathname !== spacePath && !target.pathname.startsWith(`${spacePath}/`)) return null;
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return null;
  }
}
