import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";

const MIGRATIONS = new URL("../drizzle", import.meta.url).pathname;
/** Khoá advisory tuỳ ý, dùng để tuần tự hoá các tiến trình chạy migration cùng lúc. */
const LOCK_KEY = 74_656_001;

/**
 * Áp dụng các migration Drizzle trong thư mục `drizzle/` lên database `url` (mặc định `DATABASE_URL`; thiếu thì ném lỗi).
 * Dùng một kết nối và advisory lock để nhiều service khởi động cùng lúc không chạy migration song song.
 */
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
