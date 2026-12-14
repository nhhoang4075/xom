import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { runMigrations } from "#src/migrate.ts";

const DB_NAME = `${process.env.TEST_DB_NAME ?? "xom_contract_test"}_chat_attachments`;
const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB_NAME}`);
const FOLDER = join(import.meta.dir, "../drizzle");
const LAST_TAG = "0035_chat_message_attachments";
const USER = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6001";
const PEER = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6002";
const SPACE = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6010";
const FILE = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6020";
const SPACE_MESSAGE = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6030";
const PRIVATE_IMAGE = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6040";
const PRIVATE_MESSAGE = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6050";

let raw: SQL;
let scratch: string;
let databaseCreated = false;

async function migrateUpToPrevious(url: string) {
  const journal = JSON.parse(readFileSync(join(FOLDER, "meta/_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  const before = journal.entries.slice(
    0,
    journal.entries.findIndex((entry) => entry.tag === LAST_TAG),
  );
  scratch = mkdtempSync(join(tmpdir(), "xom-chat-attachments-"));
  mkdirSync(join(scratch, "meta"));
  for (const entry of before)
    copyFileSync(join(FOLDER, `${entry.tag}.sql`), join(scratch, `${entry.tag}.sql`));
  writeFileSync(join(scratch, "meta/_journal.json"), JSON.stringify({ ...journal, entries: before }));
  const client = new SQL(url, { max: 1 });
  try {
    await migrate(drizzle({ client }), { migrationsFolder: scratch });
  } finally {
    await client.close();
  }
}

beforeAll(async () => {
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB_NAME}`);
  databaseCreated = true;
  await admin.close();
  await migrateUpToPrevious(URL);
  raw = new SQL(URL, { max: 2 });
  await raw.unsafe(`INSERT INTO users (id, handle, email, display_name) VALUES
    ('${USER}', 'attach_owner', 'attach-owner@ex.vn', 'Owner'),
    ('${PEER}', 'attach_peer', 'attach-peer@ex.vn', 'Peer')`);
  await raw.unsafe(
    `INSERT INTO spaces (id, name, template_key, created_by) VALUES ('${SPACE}', 'Attachments', 'team_office', '${USER}')`,
  );
  await raw.unsafe(
    `INSERT INTO space_members (space_id, user_id, role) VALUES ('${SPACE}', '${USER}', 'owner')`,
  );
  await raw.unsafe(`INSERT INTO files (id, space_id, name, object_key, size_bytes, mime, source, uploaded_by, completed_at)
    VALUES ('${FILE}', '${SPACE}', 'image.png', 'spaces/${SPACE}/files/${FILE}', 8, 'image/png', 'chat', '${USER}', now())`);
  await raw.unsafe(`INSERT INTO chat_messages (id, channel, space_id, author_id, body, file_id)
    VALUES ('${SPACE_MESSAGE}', 'space', '${SPACE}', '${USER}', '', '${FILE}')`);
  await raw.unsafe(`INSERT INTO chat_images
    (id, uploader_id, channel, peer_id, object_key, content_type, size_bytes, verified_at)
    VALUES ('${PRIVATE_IMAGE}', '${USER}', 'dm', '${PEER}', 'chat-images/${PRIVATE_IMAGE}', 'image/png', 8, now())`);
  await raw.unsafe(`INSERT INTO chat_messages
    (id, channel, dm_user_low, dm_user_high, author_id, body, chat_image_id)
    VALUES ('${PRIVATE_MESSAGE}', 'dm', '${USER}', '${PEER}', '${USER}', '', '${PRIVATE_IMAGE}')`);
  await raw.unsafe(`INSERT INTO chat_message_images (chat_message_id, chat_image_id, recipient_ids, sent_at)
    VALUES ('${PRIVATE_MESSAGE}', '${PRIVATE_IMAGE}', ARRAY['${USER}'::uuid, '${PEER}'::uuid], now())`);
  await runMigrations(URL);
});

afterAll(async () => {
  await raw?.close();
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  if (!databaseCreated) return;
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.close();
});

describe("migration 0035: chat message attachments", () => {
  test("moves each existing single attachment to position zero", async () => {
    const files = await raw`SELECT chat_message_id, position, file_id FROM chat_message_files`;
    const images =
      await raw`SELECT chat_message_id, position, chat_image_id, recipient_ids FROM chat_message_images`;
    expect(files).toEqual([{ chat_message_id: SPACE_MESSAGE, position: 0, file_id: FILE }]);
    expect(images).toEqual([
      {
        chat_message_id: PRIVATE_MESSAGE,
        position: 0,
        chat_image_id: PRIVATE_IMAGE,
        recipient_ids: [USER, PEER],
      },
    ]);
    const rows = await raw`SELECT id, body FROM chat_messages ORDER BY id`;
    expect(rows).toEqual([
      { id: SPACE_MESSAGE, body: "" },
      { id: PRIVATE_MESSAGE, body: "" },
    ]);
  });
});
