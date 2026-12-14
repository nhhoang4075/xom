import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { Db } from "#src/client.ts";
import { migrationConfig } from "#src/migration-config.ts";

const { migrationsSchema, migrationsTable } = migrationConfig;
const migrationTable = sql`${sql.identifier(migrationsSchema)}.${sql.identifier(migrationsTable)}`;
let requiredMigration: ReturnType<typeof readRequiredMigration> | undefined;

function readRequiredMigration() {
  const migration = readMigrationFiles(migrationConfig).at(-1);
  if (!migration || !Number.isSafeInteger(migration.folderMillis)) {
    throw new Error("The migration journal has no valid latest migration");
  }

  const content = migration.sql.join("--> statement-breakpoint");
  const lfContent = content.replaceAll("\r\n", "\n");
  const crlfContent = lfContent.replaceAll("\n", "\r\n");
  const lfHash = Bun.CryptoHasher.hash("sha256", lfContent, "hex");
  const crlfHash = Bun.CryptoHasher.hash("sha256", crlfContent, "hex");
  return { timestamp: migration.folderMillis, hash: migration.hash, lfHash, crlfHash };
}

export async function hasLatestMigration(db: Db): Promise<boolean> {
  requiredMigration ??= readRequiredMigration();
  const { timestamp, hash, lfHash, crlfHash } = requiredMigration;
  const [tracking] = await db.execute<{ present: boolean }>(sql`
    SELECT pg_catalog.to_regclass(${`${migrationsSchema}.${migrationsTable}`}) IS NOT NULL AS present
  `);
  if (!tracking?.present) return false;

  const [row] = await db.execute<{ ready: boolean }>(sql`
    SELECT EXISTS (
      SELECT 1 FROM ${migrationTable}
      WHERE created_at = ${timestamp} AND hash IN (${hash}, ${lfHash}, ${crlfHash})
    ) AS ready
  `);
  return row?.ready === true;
}
