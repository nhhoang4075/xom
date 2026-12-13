import type { MentionCandidate } from "#src/lib/chat/chat-list-types.ts";

export const MENTION_LIMIT = 6;
export const MENTION_ALL_ID = "all";
export const MENTION_ALL_NAME = "all";

export type MentionQuery = { start: number; query: string };

export type TextSegment = { kind: "text"; text: string } | { kind: "mention"; text: string };

function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

export function activeMention(
  text: string,
  caret: number,
  names: readonly string[] = [],
): MentionQuery | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before.charAt(at - 1))) return null;
  const query = before.slice(at + 1);
  if (query.includes("\n") || query.length > 30) return null;
  const finished = names.some(
    (name) =>
      name.length > 0 &&
      query.length > name.length &&
      query.startsWith(name) &&
      /\s/.test(query.charAt(name.length)),
  );
  if (finished) return null;
  return { start: at, query };
}

export function filterMentions(
  candidates: readonly MentionCandidate[],
  query: string,
  limit: number = MENTION_LIMIT,
): MentionCandidate[] {
  const needle = fold(query.trim());
  const starts: MentionCandidate[] = [];
  const contains: MentionCandidate[] = [];
  for (const candidate of candidates) {
    const name = fold(candidate.displayName);
    if (name.startsWith(needle)) starts.push(candidate);
    else if (name.includes(needle)) contains.push(candidate);
  }
  return [...starts, ...contains].slice(0, limit);
}

export function insertMention(
  text: string,
  mention: MentionQuery,
  caret: number,
  displayName: string,
): { text: string; caret: number } {
  const inserted = `@${displayName} `;
  const next = text.slice(0, mention.start) + inserted + text.slice(caret);
  return { text: next, caret: mention.start + inserted.length };
}

export function splitMentions(text: string, names: readonly string[]): TextSegment[] {
  const ordered = [...new Set(names)].filter((name) => name.length > 0).sort((a, b) => b.length - a.length);
  const segments: TextSegment[] = [];
  let buffer = "";
  let index = 0;
  while (index < text.length) {
    const atWordStart = index === 0 || /\s/.test(text.charAt(index - 1));
    if (text.charAt(index) === "@" && atWordStart) {
      const hit = ordered.find((name) => {
        if (!text.startsWith(name, index + 1)) return false;
        const after = text.charAt(index + 1 + name.length);
        return after === "" || !/[\p{L}\p{N}_]/u.test(after);
      });
      if (hit) {
        if (buffer) segments.push({ kind: "text", text: buffer });
        buffer = "";
        segments.push({ kind: "mention", text: `@${hit}` });
        index += 1 + hit.length;
        continue;
      }
    }
    buffer += text.charAt(index);
    index += 1;
  }
  if (buffer) segments.push({ kind: "text", text: buffer });
  return segments;
}
