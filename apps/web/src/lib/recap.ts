import { RecapSource } from "@xom/protocol";

export const RECAP_PARAM = "recap";

export const RECAP_LABELS: Record<RecapSource["kind"], string> = {
  gathering: "Tóm tắt tụ họp",
  meetup: "Tóm tắt sự kiện",
  focus_session: "Tóm tắt phiên tập trung",
};

export function recapSourceFrom(kind: unknown, id: unknown): RecapSource | null {
  return RecapSource.safeParse({ kind, id }).data ?? null;
}

export function recapHref({ kind, id }: RecapSource): string {
  return `/home?${RECAP_PARAM}=${encodeURIComponent(`${kind}:${id}`)}`;
}

export function readRecapParam(value: string | null): RecapSource | null {
  const [kind, id] = value?.split(":") ?? [];
  return recapSourceFrom(kind, id);
}

export const recapDraftKey = (userId: string, { kind, id }: RecapSource) => ["recap-draft", userId, kind, id];

export const recapDraftsKey = (userId: string) => ["recap-drafts", userId];

export function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} và ${names.at(-1)}`;
}
