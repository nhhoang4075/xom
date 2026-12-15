import type { NpcEventData, NpcMemory } from "@xom/protocol";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, jsonb, tstz } from "./_common.ts";
import { users } from "./identity.ts";
import { spaceMembers, spaces } from "./space.ts";

export const npcTurns = pgTable(
  "npc_turns",
  {
    id: id(),
    npcKey: text("npc_key").notNull(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    answerId: uuid("answer_id").notNull().default(sql`uuidv7()`),
    input: text("input"),
    answer: text("answer"),
    omitFromModel: boolean("omit_from_model").notNull().default(false),
    createdAt: createdAt(),
    expiresAt: tstz("expires_at").notNull(),
  },
  (t) => [
    check("npc_turns_pair", sql`(${t.input} IS NULL) = (${t.answer} IS NULL)`),
    index("npc_turns_space_member_idx").on(t.spaceId, t.npcKey, t.userId, t.expiresAt),
    index("npc_turns_expiry_idx").on(t.expiresAt),
  ],
);

export const npcEvents = pgTable(
  "npc_events",
  {
    id: id(),
    npcKey: text("npc_key").notNull(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<NpcEventData["kind"]>().notNull(),
    data: jsonb<NpcEventData>("data").notNull(),
    createdAt: createdAt(),
    expiresAt: tstz("expires_at").notNull(),
  },
  (t) => [
    check("npc_events_object", sql`jsonb_typeof(${t.data}) = 'object'`),
    index("npc_events_space_member_idx").on(t.spaceId, t.npcKey, t.userId, t.expiresAt),
    index("npc_events_expiry_idx").on(t.expiresAt),
  ],
);

export const npcMemories = pgTable(
  "npc_memories",
  {
    spaceId: uuid("space_id").notNull(),
    userId: uuid("user_id").notNull(),
    npcKey: text("npc_key").notNull(),
    kind: text("kind").$type<NpcMemory["kind"]>().notNull(),
    version: integer("version").$type<NpcMemory["version"]>().notNull(),
    data: jsonb<NpcMemory["data"]>("data").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.spaceId, t.userId, t.npcKey, t.kind] }),
    foreignKey({
      columns: [t.spaceId, t.userId],
      foreignColumns: [spaceMembers.spaceId, spaceMembers.userId],
    }).onDelete("cascade"),
    check("npc_memories_version", sql`${t.version} > 0`),
    check("npc_memories_object", sql`jsonb_typeof(${t.data}) = 'object'`),
  ],
);
