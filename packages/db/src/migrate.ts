import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";

const MIGRATIONS = new URL("../drizzle", import.meta.url).pathname;
/** Arbitrary constant: serialises concurrent migrators (several services starting at once). */
const LOCK_KEY = 74_656_001;

export async function runMigrations(url = process.env.DATABASE_URL): Promise<void> {
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new SQL(url, { max: 1 });
  try {
    await client`SELECT pg_advisory_lock(${LOCK_KEY})`;
    await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS });
    await client`SELECT pg_advisory_unlock(${LOCK_KEY})`;
  } finally {
    await client.close();
  }
}

if (import.meta.main) {
  await runMigrations();
  console.log("migrations applied");
}
