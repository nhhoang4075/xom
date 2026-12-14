import { describe, expect, test } from "bun:test";
import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";
import { formatChatTime } from "#src/lib/chat/format-chat-time.ts";
import { groupMessages } from "#src/lib/chat/group-messages.ts";
import { activeMention, filterMentions, insertMention, splitMentions } from "#src/lib/chat/mention-text.ts";

const msg = (id: string, senderId: string, sentAt: number | null, deleted = false): ChatListMessage => ({
  id,
  senderId,
  senderName: senderId,
  text: id,
  sentAt,
  deleted,
});

describe("groupMessages", () => {
  test("groups the same sender under 2 minutes and splits otherwise", () => {
    const base = 1_700_000_000_000;
    const out = groupMessages([
      msg("a", "u1", base),
      msg("b", "u1", base + 119_000),
      msg("c", "u1", base + 119_000 + 120_000),
      msg("d", "u2", base + 400_000),
    ]);
    expect(out.map((m) => m.startsGroup)).toEqual([true, false, true, true]);
    expect(out.map((m) => m.endsGroup)).toEqual([false, true, true, true]);
  });

  test("a deleted message never joins a group", () => {
    const out = groupMessages([msg("a", "u1", 1000), msg("b", "u1", 2000, true)]);
    expect(out.map((m) => m.startsGroup)).toEqual([true, true]);
  });
});

describe("formatChatTime", () => {
  test("shows only the clock for today", () => {
    const now = new Date(2026, 11, 12, 15, 0).getTime();
    expect(formatChatTime(new Date(2026, 11, 12, 9, 5).getTime(), now)).toBe("09:05");
  });

  test("adds day and month for an earlier day", () => {
    const now = new Date(2026, 11, 12, 15, 0).getTime();
    expect(formatChatTime(new Date(2026, 11, 10, 9, 5).getTime(), now)).toContain("10/12");
  });
});

describe("mentions", () => {
  const people = [
    { userId: "1", displayName: "An Nguyễn" },
    { userId: "2", displayName: "Bình" },
    { userId: "3", displayName: "Hoàng An" },
  ];

  test("finds the query after an @ at a word start", () => {
    expect(activeMention("chào @An", 8)).toEqual({ start: 5, query: "An" });
    expect(activeMention("mail@An", 7)).toBeNull();
    expect(activeMention("chào @An xong", 13)).toEqual({ start: 5, query: "An xong" });
  });

  test("stops suggesting once a picked name is followed by a space", () => {
    const names = ["nhh4075", "bien14112005"];
    expect(activeMention("@nhh4075 abc", 12, names)).toBeNull();
    expect(activeMention("@nhh4075 ạla @bien14112005 àklj", 30, names)).toBeNull();
    expect(activeMention("@nhh4075 ạla @bie", 17, names)).toEqual({ start: 13, query: "bie" });
    expect(activeMention("@nhh", 4, names)).toEqual({ start: 0, query: "nhh" });
  });

  test("filters ignoring case and diacritics, prefix first", () => {
    expect(filterMentions(people, "an").map((p) => p.userId)).toEqual(["1", "3"]);
    expect(filterMentions(people, "binh").map((p) => p.userId)).toEqual(["2"]);
    expect(filterMentions(people, "").length).toBe(3);
  });

  test("inserts the chosen name and moves the caret", () => {
    const query = { start: 5, query: "An" };
    expect(insertMention("chào @An", query, 8, "An Nguyễn")).toEqual({
      text: "chào @An Nguyễn ",
      caret: 16,
    });
  });

  test("splits known names into mention chips", () => {
    expect(splitMentions("hi @An Nguyễn, và @Bình!", ["An Nguyễn", "Bình"])).toEqual([
      { kind: "text", text: "hi " },
      { kind: "mention", text: "@An Nguyễn" },
      { kind: "text", text: ", và " },
      { kind: "mention", text: "@Bình" },
      { kind: "text", text: "!" },
    ]);
    expect(splitMentions("@Ai đó", ["An"])).toEqual([{ kind: "text", text: "@Ai đó" }]);
  });
});
