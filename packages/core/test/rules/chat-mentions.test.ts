import { describe, expect, test } from "bun:test";
import {
  type MentionMember,
  validateChatMentionAll,
  validateChatMentions,
} from "#src/rules/chat-mentions.ts";

const senderId = "sender";
const privateZoneId = "private-zone";
const members = new Map<string, MentionMember>([
  ["member", { role: "member", zoneAccess: new Set() }],
  ["allowed", { role: "member", zoneAccess: new Set([privateZoneId]) }],
  ["owner", { role: "owner", zoneAccess: new Set() }],
  ["admin", { role: "admin", zoneAccess: new Set() }],
]);

describe("chat mentions", () => {
  test("mentionAll defaults to false", () => {
    expect(validateChatMentionAll({ channel: "space", role: "member" })).toBeNull();
  });

  for (const role of ["owner", "admin"] as const) {
    for (const channel of ["space", "zone"] as const) {
      test(`${role} can use mentionAll in ${channel} chat`, () => {
        expect(validateChatMentionAll({ channel, mentionAll: true, role })).toBeNull();
      });
    }
  }

  for (const role of ["member", "guest"] as const) {
    for (const channel of ["space", "zone"] as const) {
      test(`${role} cannot use mentionAll in ${channel} chat`, () => {
        expect(validateChatMentionAll({ channel, mentionAll: true, role })).toBe("forbidden");
      });
    }
  }

  test("rejects mentionAll in a DM with validation_failed", () => {
    expect(validateChatMentionAll({ channel: "dm", mentionAll: true, role: "owner" })).toBe(
      "validation_failed",
    );
  });

  test("drops nonmembers and the sender", () => {
    expect(
      validateChatMentions({
        channel: "space",
        mentions: ["outside", senderId, "member"],
        senderId,
        members,
        privateZoneId: null,
      }),
    ).toEqual(["member"]);
  });

  test("deduplicates IDs while keeping their first order", () => {
    expect(
      validateChatMentions({
        channel: "zone",
        mentions: ["member", "allowed", "member", "allowed"],
        senderId,
        members,
        privateZoneId: null,
      }),
    ).toEqual(["member", "allowed"]);
  });

  test("accepts 10 submitted IDs and rejects 11 even when repeated", () => {
    const input = { channel: "space" as const, senderId, members, privateZoneId: null };
    expect(validateChatMentions({ ...input, mentions: Array(10).fill("member") })).toEqual(["member"]);
    expect(validateChatMentions({ ...input, mentions: Array(11).fill("member") })).toBeNull();
  });

  test("rejects nonempty DM mentions and accepts an empty list", () => {
    const input = { channel: "dm" as const, senderId, members, privateZoneId: null };
    expect(validateChatMentions({ ...input, mentions: ["member"] })).toBeNull();
    expect(validateChatMentions({ ...input, mentions: [] })).toEqual([]);
  });

  test("a private zone keeps only members with entry access and owner or admin", () => {
    expect(
      validateChatMentions({
        channel: "zone",
        mentions: ["member", "allowed", "owner", "admin", "outside"],
        senderId,
        members,
        privateZoneId,
      }),
    ).toEqual(["allowed", "owner", "admin"]);
  });
});
