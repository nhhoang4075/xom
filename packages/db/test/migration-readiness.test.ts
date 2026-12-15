import { expect, test } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { createDb, hasLatestMigration, runMigrations } from "#src/index.ts";

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const MIGRATIONS = new URL("../drizzle/", import.meta.url);

test("only a committed latest shipped migration opens the schema gate", async () => {
  const databaseName = `xom_readiness_${Bun.randomUUIDv7().slice(-12)}`;
  const databaseUrl = new URL(ADMIN_URL);
  databaseUrl.pathname = `/${databaseName}`;
  const admin = new SQL(ADMIN_URL, { max: 1 });
  const { db, client, close } = createDb(databaseUrl.toString(), { max: 1 });
  const migration = new SQL(databaseUrl.toString(), { max: 1 });
  const scratch = await mkdtemp(join(tmpdir(), "xom-migration-readiness-"));

  try {
    await admin.unsafe(`CREATE DATABASE ${databaseName}`);
    expect(await hasLatestMigration(db)).toBe(false);
    await client`CREATE SCHEMA drizzle`;
    expect(await hasLatestMigration(db)).toBe(false);
    await client`CREATE TABLE drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)`;
    expect(await hasLatestMigration(db)).toBe(false);

    const journal = (await Bun.file(new URL("meta/_journal.json", MIGRATIONS)).json()) as {
      entries: { tag: string; when: number }[];
    };
    const phaseBIndex = journal.entries.findIndex(({ tag }) => tag === "0030_phase_b_fund");
    const required = journal.entries.at(-1);
    if (phaseBIndex === -1 || !required || required.tag === "0030_phase_b_fund") {
      throw new Error("This test needs a shipped migration after Phase B");
    }
    const oldEntries = journal.entries.slice(0, phaseBIndex + 1);
    await mkdir(join(scratch, "meta"));
    await Promise.all(
      oldEntries.map(({ tag }) => copyFile(new URL(`${tag}.sql`, MIGRATIONS), join(scratch, `${tag}.sql`))),
    );
    await Bun.write(
      join(scratch, "meta", "_journal.json"),
      JSON.stringify({ ...journal, entries: oldEntries }),
    );
    await migrate(drizzle({ client: migration }), { migrationsFolder: scratch });
    expect(await hasLatestMigration(db)).toBe(false);

    await expect(
      migration.begin(async (tx) => {
        for (const { tag, when } of journal.entries.slice(phaseBIndex + 1)) {
          const sql = await Bun.file(new URL(`${tag}.sql`, MIGRATIONS)).text();
          for (const statement of sql.split("--> statement-breakpoint")) {
            if (statement.trim()) await tx.unsafe(statement);
          }
          const hash = new Bun.CryptoHasher("sha256").update(sql).digest("hex");
          await tx`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES (${hash}, ${when})`;
        }
        expect(await hasLatestMigration(db)).toBe(false);
        throw new Error("Roll back the migration");
      }),
    ).rejects.toThrow("Roll back the migration");
    expect(await hasLatestMigration(db)).toBe(false);

    await runMigrations(databaseUrl.toString());
    expect(await hasLatestMigration(db)).toBe(true);

    await client`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES (${"future migration"}, ${required.when + 1})`;
    expect(await hasLatestMigration(db)).toBe(true);
    await client`UPDATE drizzle.__drizzle_migrations SET hash = ${"wrong hash"} WHERE created_at = ${required.when}`;
    expect(await hasLatestMigration(db)).toBe(false);
  } finally {
    await Promise.all([close(), migration.close()]);
    try {
      await admin.unsafe(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
    } finally {
      await Promise.all([admin.close(), rm(scratch, { recursive: true, force: true })]);
    }
  }
}, 15_000);
