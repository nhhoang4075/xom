import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { runMigrations } from "#src/migrate.ts";

const DB_NAME = `${process.env.TEST_DB_NAME ?? "xom_contract_test"}_space_timezone`;
const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB_NAME}`);
const FOLDER = join(import.meta.dir, "../drizzle");
const LAST_TAG = "0017_backfill_space_timezone";

let raw: SQL;
let scratch: string;

const id = (n: number) => `019a2b3c-4d5e-7f60-8a1b-2c3d4e5f61${String(n).padStart(2, "0")}`;

async function migrateUpToPrevious(url: string) {
  const journal = JSON.parse(readFileSync(join(FOLDER, "meta/_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  const before = journal.entries.slice(
    0,
    journal.entries.findIndex((e) => e.tag === LAST_TAG),
  );
  scratch = mkdtempSync(join(tmpdir(), "xom-space-timezone-"));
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

const OWNERS: [n: number, label: string, settings: unknown][] = [
  [1, "Tokyo", { timeZone: "Asia/Tokyo" }],
  [2, "lowercase", { timeZone: "asia/tokyo" }],
  [3, "alias", { timeZone: "Asia/Saigon" }],
  [4, "no time zone", { theme: "dark" }],
  [5, "no settings row", null],
  [6, "already set", { timeZone: "Europe/Paris" }],
  [7, "lowercase alias", { timeZone: "europe/kiev" }],
  [8, "unknown", { timeZone: "Mars/Base" }],
  [9, "old Intl name", { timeZone: "Asia/Calcutta" }],
];

beforeAll(async () => {
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB_NAME}`);
  await admin.close();
  await migrateUpToPrevious(URL);
  raw = new SQL(URL, { max: 2 });
  for (const [n, label, settings] of OWNERS) {
    await raw.unsafe(
      `INSERT INTO users (id, handle, email, display_name) VALUES ('${id(n)}', 'owner_${n}', 'owner${n}@ex.vn', '${label}')`,
    );
    if (settings !== null)
      await raw.unsafe(
        `INSERT INTO user_settings (user_id, settings) VALUES ('${id(n)}', '${JSON.stringify(settings)}'::jsonb)`,
      );
    await raw.begin(async (tx) => {
      await tx.unsafe(
        `INSERT INTO spaces (id, name, template_key, created_by${n === 6 ? ", timezone" : ""})
         VALUES ('${id(n + 50)}', 'Xóm ${n}', 'team_office', '${id(n)}'${n === 6 ? ", 'America/New_York'" : ""})`,
      );
      await tx.unsafe(
        `INSERT INTO space_members (space_id, user_id, role) VALUES ('${id(n + 50)}', '${id(n)}', 'owner')`,
      );
    });
  }
  await runMigrations(URL);
});

afterAll(async () => {
  await raw?.close();
  rmSync(scratch, { recursive: true, force: true });
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.close();
});

describe("migration 0017: every existing xóm gets a time zone", () => {
  test("the owner's time zone is matched ignoring letter case and aliases; anything else falls back to Asia/Ho_Chi_Minh; a set one is kept", async () => {
    const rows: { id: string; timezone: string | null }[] =
      await raw`SELECT id, timezone FROM spaces ORDER BY id`;
    expect(rows.map((r) => r.timezone)).toEqual([
      "Asia/Tokyo",
      "Asia/Tokyo",
      "Asia/Ho_Chi_Minh",
      "Asia/Ho_Chi_Minh",
      "Asia/Ho_Chi_Minh",
      "America/New_York",
      "Europe/Kyiv",
      "Asia/Ho_Chi_Minh",
      "Asia/Kolkata",
    ]);
  });
});
