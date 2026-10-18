import { sql } from "drizzle-orm";
import { customType, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Cột khoá chính `id`: UUIDv7 do app sinh (`Bun.randomUUIDv7`); dự phòng cho service ngôn ngữ khác là hàm SQL `uuidv7()` tạo ở migration 0000.
 */
export const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`)
    .$defaultFn(() => Bun.randomUUIDv7());

/** Cột `created_at` (timestamptz, không null, mặc định `now()`). */
export const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** Cột `updated_at` (timestamptz, không null, mặc định `now()`, tự cập nhật khi sửa qua Drizzle). */
export const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** Cặp cột `created_at` + `updated_at`, rải vào bảng bằng `...timestamps()`. */
export const timestamps = () => ({ createdAt: createdAt(), updatedAt: updatedAt() });

/** Cột timestamptz có tên `name`, cho phép null (tự thêm `.notNull()` nếu cần). */
export const tstz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Cột jsonb có kiểu `T`, tuần tự hoá đúng một lần với driver bun-sql.
 * `jsonb()` có sẵn của Drizzle bị stringify hai lần trên bun-sql (xem docs/stack/postgres-prisma.html).
 */
export const jsonb = <T = unknown>(name: string) =>
  customType<{ data: T; driverData: unknown }>({
    dataType: () => "jsonb",
    toDriver: (v) => v,
    fromDriver: (v) => (typeof v === "string" ? (JSON.parse(v) as T) : (v as T)),
  })(name);

/** Cột `bytea` (dữ liệu nhị phân, kiểu `Uint8Array`); dùng cho trạng thái Yjs. */
export const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => "bytea",
});
