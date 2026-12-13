import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WEARABLE_ITEMS } from "@xom/core/catalog/wearables";
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { runMigrations } from "#src/migrate.ts";

const DB_NAME = `${process.env.TEST_DB_NAME ?? "xom_contract_test"}_paid_wearables`;
const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB_NAME}`);
const FOLDER = join(import.meta.dir, "../drizzle");
const TAG = "0025_grant_paid_wearables";
const MIGRATION_SQL = readFileSync(join(FOLDER, `${TAG}.sql`), "utf8");

let raw: SQL;
let scratch: string;

const id = (n: number) => `019a2b3c-4d5e-7f60-8a1b-2c3d4e5f61${String(n).padStart(2, "0")}`;
const part = (itemKey: string, variant = "01") => ({ itemKey, variant });
const look = (outfit: string, hair: string | null) => ({
  body: { itemKey: "body_01" },
  outfit: part(outfit),
  hair: hair === null ? null : part(hair),
});

const LOOKS: [n: number, look: unknown][] = [
  [1, look("outfit_05", "hair_10")],
  [2, look("outfit_01", "hair_02")],
  [3, look("outfit_05", null)],
  [4, {}],
  [5, look("outfit_21", "hair_26")],
];

async function migrateUpToPrevious(url: string) {
  const journal = JSON.parse(readFileSync(join(FOLDER, "meta/_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  const before = journal.entries.slice(
    0,
    journal.entries.findIndex((e) => e.tag === TAG),
  );
  scratch = mkdtempSync(join(tmpdir(), "xom-paid-wearables-"));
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

async function owned(): Promise<string[]> {
  const rows =
    await raw`SELECT user_id, item_key, ledger_entry_id FROM user_items ORDER BY user_id, item_key`;
  return rows.map(
    (r: { user_id: string; item_key: string; ledger_entry_id: string | null }) =>
      `${r.user_id.slice(-2)}:${r.item_key}:${r.ledger_entry_id ?? "-"}`,
  );
}

beforeAll(async () => {
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB_NAME}`);
  await admin.close();
  await migrateUpToPrevious(URL);
  raw = new SQL(URL, { max: 2 });
  await raw.unsafe(`INSERT INTO items (item_key, kind, layer, name, price) VALUES
    ('body_01', 'wearable', 'body', 'Tông da 01', 0),
    ('outfit_01', 'wearable', 'outfit', 'Trang phục 01', 0),
    ('outfit_05', 'wearable', 'outfit', 'Trang phục 05', 0),
    ('hair_02', 'wearable', 'hair', 'Kiểu tóc 02', 0),
    ('hair_10', 'wearable', 'hair', 'Kiểu tóc 10', 0)
    ON CONFLICT (item_key) DO NOTHING`);
  for (const [n, value] of LOOKS)
    await raw.unsafe(
      `INSERT INTO users (id, handle, email, display_name, look)
       VALUES ('${id(n)}', 'paid_${n}', 'paid${n}@ex.vn', 'Người ${n}', '${JSON.stringify(value)}'::jsonb)`,
    );
  await raw.unsafe(`INSERT INTO user_items (user_id, item_key) VALUES ('${id(3)}', 'outfit_05')`);
  await runMigrations(URL);
});

afterAll(async () => {
  await raw?.close();
  rmSync(scratch, { recursive: true, force: true });
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.close();
});

describe("migration 0025: grant styles that became paid", () => {
  test("a stored look wearing a paid style owns it with no ledger entry; free styles and empty looks get nothing", async () => {
    expect(await owned()).toEqual(["01:hair_10:-", "01:outfit_05:-", "03:outfit_05:-"]);
  });

  test("running it again adds nothing", async () => {
    await raw.unsafe(MIGRATION_SQL);
    expect(await owned()).toEqual(["01:hair_10:-", "01:outfit_05:-", "03:outfit_05:-"]);
  });

  test("it grants exactly the styles that have a price in the catalog", () => {
    const listed = [...(MIGRATION_SQL.match(/IN \(([^)]*)\)/)?.[1] ?? "").matchAll(/'([a-z]+_\d{2})'/g)].map(
      (match) => match[1],
    );
    const paid = WEARABLE_ITEMS.filter((item) => (item.price ?? 0) > 0).map((item) => item.itemKey);
    expect(new Set(listed)).toEqual(new Set(paid));
  });
});
