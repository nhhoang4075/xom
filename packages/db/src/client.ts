import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import * as schema from "./schema/index.ts";

/** Kiểu của handle database (Drizzle trên Bun SQL, có schema đầy đủ). */
export type Db = ReturnType<typeof createDb>["db"];
/** Handle của một transaction, tham số của callback trong `db.transaction()`. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Bất cứ thứ gì chạy được truy vấn: pool (`Db`) hoặc transaction đang mở (`Tx`). */
export type DbOrTx = Db | Tx;

/**
 * Tạo kết nối Postgres (Bun SQL + Drizzle). Tạo MỘT lần cho mỗi tiến trình rồi dùng chung.
 * Trả `db`, `client` thô và `close()`; `url` mặc định là `DATABASE_URL` (thiếu thì ném lỗi), `max` là số kết nối tối đa của pool (mặc định 10).
 */
export function createDb(url = process.env.DATABASE_URL, opts: { max?: number } = {}) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new SQL(url, { max: opts.max ?? 10 });
  const db = drizzle({ client, schema });
  return { db, client, close: () => client.close() };
}
