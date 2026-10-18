import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import * as schema from "./schema/index.ts";

export type Db = ReturnType<typeof createDb>["db"];
/** Transaction handle passed to callbacks of db.transaction(). */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Anything that can run queries: the pool or an open transaction. */
export type DbOrTx = Db | Tx;

/** Create ONE per process and share it. */
export function createDb(url = process.env.DATABASE_URL, opts: { max?: number } = {}) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new SQL(url, { max: opts.max ?? 10 });
  const db = drizzle({ client, schema });
  return { db, client, close: () => client.close() };
}
