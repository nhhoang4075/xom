import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { runMigrations } from "#src/migrate.ts";

const DB_NAME = `${process.env.TEST_DB_NAME ?? "xom_contract_test"}_look_migration`;
const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB_NAME}`);
const FOLDER = join(import.meta.dir, "../drizzle");
const LAST_TAG = "0014_avatar_look_layers";

let raw: SQL;
let scratch: string;

const id = (n: number) => `019a2b3c-4d5e-7f60-8a1b-2c3d4e5f60${String(n).padStart(2, "0")}`;

async function migrateUpToPrevious(url: string) {
  const journal = JSON.parse(readFileSync(join(FOLDER, "meta/_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  const before = journal.entries.slice(
    0,
    journal.entries.findIndex((e) => e.tag === LAST_TAG),
  );
  scratch = mkdtempSync(join(tmpdir(), "xom-look-migration-"));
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

const OLD_WIRE_LOOK = {
  body: "body_basic",
  skin: "skin_basic",
  eyes: "eyes_round",
  hair: "hair_short",
  top: "top_tee",
  bottom: "bottom_jeans",
  shoes: "shoes_sneakers",
  accessory: null,
};
const OLD_SPEC_LOOK = {
  v: 1,
  body: { itemKey: "body_basic" },
  skin: { itemKey: "skin_basic", variant: "tone_3" },
  eyes: { itemKey: "eyes_round", variant: "brown" },
  hair: { itemKey: "hair_short", variant: "black" },
  top: { itemKey: "top_tee", variant: "blue" },
  bottom: { itemKey: "bottom_jeans", variant: "navy" },
  shoes: { itemKey: "shoes_sneakers", variant: "white" },
  accessory: null,
};
const NEW_LOOK = {
  body: { itemKey: "body_02" },
  outfit: { itemKey: "outfit_01", variant: "03" },
  hair: { itemKey: "hair_02", variant: "05" },
};
const NEW_LOOK_BALD = { ...NEW_LOOK, hair: null };

const LOOKS: [id: number, label: string, look: unknown, kept: boolean][] = [
  [1, "old wire shape", OLD_WIRE_LOOK, false],
  [2, "old spec shape with v", OLD_SPEC_LOOK, false],
  [3, "partial look", { body: "body_basic" }, false],
  [4, "new shape", NEW_LOOK, true],
  [5, "new shape without hair", NEW_LOOK_BALD, true],
  [6, "empty look", {}, true],
  [7, "outfit without variant", { ...NEW_LOOK, outfit: { itemKey: "outfit_01" } }, false],
  [8, "hair key missing", { body: NEW_LOOK.body, outfit: NEW_LOOK.outfit }, false],
  [9, "json null", null, false],
  [10, "hair as a plain string", { ...NEW_LOOK, hair: "hair_02" }, false],
];

beforeAll(async () => {
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB_NAME}`);
  await admin.close();
  await migrateUpToPrevious(URL);
  raw = new SQL(URL, { max: 2 });
  for (const [n, label, look] of LOOKS)
    await raw.unsafe(
      `INSERT INTO users (id, handle, email, display_name, look)
       VALUES ('${id(n)}', 'user_${n}', 'user${n}@ex.vn', '${label}', '${JSON.stringify(look)}'::jsonb)`,
    );
  await raw.unsafe(`INSERT INTO items (item_key, kind, layer, name, price) VALUES
    ('body_basic', 'wearable', 'body', 'Dáng chuẩn', 0),
    ('hair_short', 'wearable', 'hair', 'Tóc ngắn', 0),
    ('skin_basic', 'wearable', 'skin', 'Tông da', 0),
    ('eyes_round', 'wearable', 'eyes', 'Mắt tròn', 0),
    ('top_tee', 'wearable', 'top', 'Áo thun', 0),
    ('bottom_jeans', 'wearable', 'bottom', 'Quần jean', 0),
    ('shoes_sneakers', 'wearable', 'shoes', 'Giày', 0),
    ('acc_cap', 'wearable', 'accessory', 'Mũ', 60)`);
  await raw.unsafe(`INSERT INTO items (item_key, kind, name, price, footprint_w, footprint_h)
    VALUES ('test_table', 'furniture', 'Bàn thử', 10, 2, 1)`);
  await raw.unsafe(`INSERT INTO user_items (user_id, item_key) VALUES
    ('${id(1)}', 'hair_short'), ('${id(1)}', 'top_tee'), ('${id(2)}', 'acc_cap'), ('${id(2)}', 'body_basic')`);
  await runMigrations(URL);
});

afterAll(async () => {
  await raw?.close();
  rmSync(scratch, { recursive: true, force: true });
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.close();
});

describe("migration 0014: avatar look layers", () => {
  test("a look that is not the new shape becomes {}, a valid one is untouched", async () => {
    const rows = await raw`SELECT id, look FROM users ORDER BY id`;
    const byId = new Map(rows.map((r: { id: string; look: unknown }) => [r.id, r.look]));
    for (const [n, label, look, kept] of LOOKS)
      expect([label, byId.get(id(n))]).toEqual([label, kept ? look : {}]);
  });

  test("the look_layer enum is exactly body, outfit, hair", async () => {
    const [row] = await raw`SELECT enum_range(NULL::look_layer)::text AS labels`;
    expect(row.labels).toBe("{body,outfit,hair}");
  });

  test("every old wearable is kept, retired and moved to the nearest new layer; furniture is untouched", async () => {
    const items =
      await raw`SELECT item_key, layer, retired_at IS NOT NULL AS retired FROM items WHERE item_key NOT IN ('cabinet', 'calendar', 'whiteboard', 'radio') ORDER BY item_key`;
    expect(
      items.map((r: { item_key: string; layer: string | null; retired: boolean }) => [
        r.item_key,
        r.layer,
        r.retired,
      ]),
    ).toEqual([
      ["acc_cap", "outfit", true],
      ["body_basic", "body", true],
      ["bottom_jeans", "outfit", true],
      ["eyes_round", "body", true],
      ["hair_short", "hair", true],
      ["shoes_sneakers", "outfit", true],
      ["skin_basic", "body", true],
      ["test_table", null, false],
      ["top_tee", "outfit", true],
    ]);
  });

  test("user_items are not touched", async () => {
    const owned = await raw`SELECT user_id, item_key FROM user_items ORDER BY item_key`;
    expect(owned.map((r: { user_id: string; item_key: string }) => [r.user_id, r.item_key])).toEqual([
      [id(2), "acc_cap"],
      [id(2), "body_basic"],
      [id(1), "hair_short"],
      [id(1), "top_tee"],
    ]);
  });

  test("a removed layer value is refused by the new enum", async () => {
    let code = "no error";
    try {
      await raw.unsafe(
        `INSERT INTO items (item_key, kind, layer, name) VALUES ('skin_new', 'wearable', 'skin', 'x')`,
      );
    } catch (e) {
      const err = e as { errno?: string; code?: string };
      code = err.errno ?? err.code ?? "unknown";
    }
    expect(code).toBe("22P02");
  });
});
