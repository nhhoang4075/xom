import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { resolveDatabaseSchema } from "./database-schema.ts";
import * as schema from "./schema/index.ts";

export type Db = ReturnType<typeof createDb>["db"];
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

export function createDb(
  url = process.env.DATABASE_URL,
  opts: { max?: number; databaseSchema?: string } = {},
) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const databaseSchema = resolveDatabaseSchema(opts.databaseSchema ?? process.env.DATABASE_SCHEMA);
  const client = new SQL(url, {
    max: opts.max ?? 10,
    ...(databaseSchema ? { connection: { search_path: databaseSchema } } : {}),
  });
  const db = drizzle({ client, schema });
  return { db, client, close: () => client.close() };
}
