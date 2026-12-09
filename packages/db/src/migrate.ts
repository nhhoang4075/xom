import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";

import { resolveDatabaseSchema } from "./database-schema.ts";

const MIGRATIONS = new URL("../drizzle", import.meta.url).pathname;
const LOCK_KEY = 74_656_001;

export async function runMigrations(
  url = process.env.DATABASE_URL,
  opts: { databaseSchema?: string } = {},
): Promise<void> {
  if (!url) throw new Error("DATABASE_URL is not set");
  const databaseSchema = resolveDatabaseSchema(opts.databaseSchema ?? process.env.DATABASE_SCHEMA);
  const client = new SQL(url, {
    max: 1,
    ...(databaseSchema ? { connection: { search_path: databaseSchema } } : {}),
  });
  try {
    await client`SELECT pg_advisory_lock(${LOCK_KEY})`;
    if (databaseSchema) await client.unsafe(`CREATE SCHEMA IF NOT EXISTS ${databaseSchema}`);
    await migrate(drizzle({ client }), {
      migrationsFolder: MIGRATIONS,
      ...(databaseSchema ? { migrationsSchema: databaseSchema } : {}),
    });
    await client`SELECT pg_advisory_unlock(${LOCK_KEY})`;
  } finally {
    await client.close();
  }
}

if (import.meta.main) {
  await runMigrations();
  console.log("migrations applied");
}
