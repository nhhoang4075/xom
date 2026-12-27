import { Handle } from "@xom/protocol";
import { safeNext } from "#src/lib/paths.ts";

export type HandleStatus = "unchanged" | "invalid" | "checking" | "free" | "taken" | "unknown";

export function onboardingPath(next: string): string {
  return `/onboarding?next=${encodeURIComponent(next)}`;
}

export function onboardingNext(search: string): string | null {
  const next = safeNext(new URLSearchParams(search).get("next"));
  return next === "/" ? null : next;
}

export function handleStatus({
  handle,
  current,
  checked,
  owner,
}: {
  handle: string;
  current: string;
  checked: string | null;
  owner: "none" | "someone" | "unknown" | undefined;
}): HandleStatus {
  if (handle === current) return "unchanged";
  if (!Handle.safeParse(handle).success) return "invalid";
  if (checked !== handle || owner === undefined) return "checking";
  if (owner === "unknown") return "unknown";
  return owner === "none" ? "free" : "taken";
}
