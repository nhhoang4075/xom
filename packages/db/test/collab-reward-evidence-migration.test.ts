import { afterAll, beforeAll, expect, test } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { runMigrations } from "#src/migrate.ts";

const DB_NAME = `${process.env.TEST_DB_NAME ?? "xom_contract_test"}_collab_reward_evidence`;
const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB_NAME}`);
const FOLDER = join(import.meta.dir, "../drizzle");
const TARGET_TAG = "0043_preserve_collab_reward_evidence";

let raw: SQL | undefined;
let scratch = "";
let collabDocName = "";
let spaceId = "";
let zoneId = "";
let userId = "";
let sourceBusEventId = "";

async function migrateUpToPrevious(url: string) {
  const journal = (await Bun.file(join(FOLDER, "meta/_journal.json")).json()) as {
    entries: { tag: string }[];
    [key: string]: unknown;
  };
  const targetIndex = journal.entries.findIndex(({ tag }) => tag === TARGET_TAG);
  if (targetIndex < 0) throw new Error("Target migration is missing from the journal");
  const before = journal.entries.slice(0, targetIndex);
  scratch = await mkdtemp(join(tmpdir(), "xom-collab-reward-evidence-"));
  await mkdir(join(scratch, "meta"));
  await Promise.all(
    before.map(({ tag }) => copyFile(join(FOLDER, `${tag}.sql`), join(scratch, `${tag}.sql`))),
  );
  await Bun.write(join(scratch, "meta/_journal.json"), JSON.stringify({ ...journal, entries: before }));
  const client = new SQL(url, { max: 1 });
  try {
    await migrate(drizzle({ client }), { migrationsFolder: scratch });
  } finally {
    await client.close();
  }
}

beforeAll(async () => {
  const admin = new SQL(ADMIN_URL, { max: 1 });
  try {
    await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
    await admin.unsafe(`CREATE DATABASE ${DB_NAME}`);
  } finally {
    await admin.close();
  }

  await migrateUpToPrevious(URL);
  raw = new SQL(URL, { max: 2 });
  userId = Bun.randomUUIDv7();
  spaceId = Bun.randomUUIDv7();
  zoneId = Bun.randomUUIDv7();
  const boardPageId = Bun.randomUUIDv7();
  sourceBusEventId = Bun.randomUUIDv7();
  collabDocName = `space/${spaceId}/board/${boardPageId}`;

  await raw`INSERT INTO users (id, handle, email, display_name)
    VALUES (${userId}, 'evidence_owner', 'evidence@example.test', 'Evidence Owner')`;
  await raw.begin(async (tx) => {
    await tx`INSERT INTO spaces (id, name, template_key, created_by)
      VALUES (${spaceId}, 'Evidence Space', 'team_office', ${userId})`;
    await tx`INSERT INTO space_members (space_id, user_id, role) VALUES (${spaceId}, ${userId}, 'owner')`;
  });
  await raw`INSERT INTO zones (id, space_id, zone_key, name)
    VALUES (${zoneId}, ${spaceId}, 'evidence-zone', 'Evidence Zone')`;
  await raw`INSERT INTO collab_docs (name, space_id, kind, yjs_state)
    VALUES (${collabDocName}, ${spaceId}, 'board', decode('01', 'hex'))`;
  await raw`INSERT INTO collab_reward_updates
    (collab_doc_name, space_id, zone_id, user_id, updated_at, bus_event_id)
    VALUES (${collabDocName}, ${spaceId}, ${zoneId}, ${userId}, ${new Date("2026-12-10T10:00:00Z")}, ${sourceBusEventId})`;
  await runMigrations(URL);
});

afterAll(async () => {
  await raw?.close();
  if (scratch) await rm(scratch, { recursive: true, force: true });
  const admin = new SQL(ADMIN_URL, { max: 1 });
  try {
    await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  } finally {
    await admin.close();
  }
});

test("migration 0043 preserves reward evidence when the drawing is deleted", async () => {
  if (!raw) throw new Error("Database connection is missing");
  await raw`DELETE FROM collab_docs WHERE name = ${collabDocName}`;

  const drawings = await raw`SELECT name FROM collab_docs WHERE name = ${collabDocName}`;
  const evidence = await raw`SELECT collab_doc_name, space_id, zone_id, user_id, bus_event_id
    FROM collab_reward_updates`;
  expect(drawings).toEqual([]);
  expect(evidence).toEqual([
    {
      collab_doc_name: collabDocName,
      space_id: spaceId,
      zone_id: zoneId,
      user_id: userId,
      bus_event_id: sourceBusEventId,
    },
  ]);

  const constraints = await raw`SELECT conname, confdeltype
    FROM pg_constraint
    WHERE conrelid = 'public.collab_reward_updates'::regclass AND contype = 'f'
    ORDER BY conname`;
  expect(constraints).toEqual([
    { conname: "collab_reward_updates_space_id_spaces_id_fk", confdeltype: "c" },
    { conname: "collab_reward_updates_user_id_users_id_fk", confdeltype: "c" },
    { conname: "collab_reward_updates_zone_same_space_fk", confdeltype: "c" },
  ]);
});
