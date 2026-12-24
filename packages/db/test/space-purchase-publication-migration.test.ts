import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { runMigrations } from "#src/migrate.ts";

const DB_NAME = `${process.env.TEST_DB_NAME ?? "xom_contract_test"}_purchase_publication`;
const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB_NAME}`);
const FOLDER = join(import.meta.dir, "../drizzle");
const TARGET = "0044_space_purchase_publications";

test("purchase publication migration applies after the recording and evidence migrations", async () => {
  const admin = new SQL(ADMIN_URL, { max: 1 });
  const scratch = await mkdtemp(join(tmpdir(), "xom-purchase-publication-"));
  let raw: SQL | undefined;
  try {
    await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
    await admin.unsafe(`CREATE DATABASE ${DB_NAME}`);
    const journal = (await Bun.file(join(FOLDER, "meta/_journal.json")).json()) as {
      entries: { tag: string; when: number }[];
      [key: string]: unknown;
    };
    const target = journal.entries.findIndex(({ tag }) => tag === TARGET);
    expect(target).toBeGreaterThan(0);
    const previous = journal.entries.slice(0, target);
    expect(previous.at(-1)?.tag).toBe("0043_preserve_collab_reward_evidence");
    const entry = journal.entries[target]!;
    expect(entry.when).toBeGreaterThan(previous.at(-1)!.when);
    await mkdir(join(scratch, "meta"));
    await Promise.all(
      previous.map(({ tag }) => copyFile(join(FOLDER, `${tag}.sql`), join(scratch, `${tag}.sql`))),
    );
    await Bun.write(join(scratch, "meta/_journal.json"), JSON.stringify({ ...journal, entries: previous }));
    raw = new SQL(URL, { max: 1 });
    await migrate(drizzle({ client: raw }), { migrationsFolder: scratch });
    expect(await raw`SELECT to_regclass('public.item_purchase_publications') AS name`).toEqual([
      { name: null },
    ]);
    await runMigrations(URL);
    const columns = await raw`SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'item_purchase_publications' ORDER BY column_name`;
    expect(columns).toEqual([{ column_name: "buyer_id" }, { column_name: "ledger_entry_id" }]);
    const sql = await Bun.file(join(FOLDER, `${TARGET}.sql`)).text();
    const digest = createHash("sha256").update(sql).digest("hex");
    const applied = await raw`SELECT hash FROM drizzle.__drizzle_migrations WHERE created_at = ${entry.when}`;
    expect(applied).toEqual([{ hash: digest }]);
  } finally {
    await raw?.close();
    await rm(scratch, { recursive: true, force: true });
    await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
    await admin.close();
  }
}, 30000);
