import type { DbOrTx } from "@xom/db";
import { idempotencyKeys } from "@xom/db/schema";
import { and, eq, lt } from "drizzle-orm";
import type { Deps } from "./deps.ts";
import { AppError } from "./errors.ts";
import { canonicalJson, sha256Hex } from "./hash.ts";

const IDEMPOTENCY_RETENTION_MS = 24 * 60 * 60 * 1000;

export type IdempotencyParams = {
  db: DbOrTx;
  userId: string;
  key: string;
  operationId: string;
  body: unknown;
};

export type StoredResponse = {
  statusCode: number;
  response: unknown;
};

/**
 * Kiểm tra và giữ chỗ idempotency key trong Postgres (spec/05 §5, spec/06 §2).
 * Trả về `StoredResponse` nếu request đã hoàn thành trước đó (cần phát lại).
 * Trả về `null` nếu giữ chỗ thành công (request đầu tiên, được phép chạy handler).
 * Ném `idempotency_conflict` nếu cùng key nhưng khác endpoint hoặc khác body.
 * Request song song chờ ràng buộc khoá chính; khi request đầu commit, đọc và phát lại kết quả đã lưu.
 */
export async function reserveIdempotency(params: IdempotencyParams): Promise<StoredResponse | null> {
  const { db, userId, key, operationId, body } = params;
  if (!key || key.length < 8 || key.length > 64) {
    throw new AppError("idempotency_key_missing", "Header Idempotency-Key phải từ 8 đến 64 ký tự.");
  }

  const bodyHash = await sha256Hex(canonicalJson(body ?? null));

  const [inserted] = await db
    .insert(idempotencyKeys)
    .values({
      userId,
      key,
      operationId,
      bodyHash,
      statusCode: null,
      response: null,
      completedAt: null,
    })
    .onConflictDoNothing()
    .returning({ key: idempotencyKeys.key });
  if (inserted) {
    // Giữ chỗ thành công: request đầu tiên
    return null;
  }

  // ON CONFLICT waits for an uncommitted reservation to finish. Lock the committed row while reading it.
  const [existing] = await db
    .select()
    .from(idempotencyKeys)
    .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)))
    .for("update");
  if (!existing) return reserveIdempotency(params);

  if (existing.operationId !== operationId || existing.bodyHash !== bodyHash) {
    throw new AppError(
      "idempotency_conflict",
      "Khoá Idempotency-Key đã được dùng cho thao tác khác hoặc nội dung khác.",
    );
  }
  if (!existing.completedAt || existing.statusCode === null) {
    throw new AppError("conflict", "Yêu cầu trước đó chưa hoàn tất. Hãy thử lại sau.");
  }
  return {
    statusCode: existing.statusCode,
    response: existing.response,
  };
}

/**
 * Cập nhật kết quả khi thao tác hoàn thành.
 */
export async function completeIdempotency(
  db: DbOrTx,
  userId: string,
  key: string,
  statusCode: number,
  response: unknown,
): Promise<void> {
  await db
    .update(idempotencyKeys)
    .set({
      statusCode,
      response,
      completedAt: new Date(),
    })
    .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)));
}

/** Xoá response idempotency có `created_at` quá 24 giờ (spec/06 §8). */
export async function deleteExpiredIdempotencyKeys(deps: Pick<Deps, "db" | "clock">): Promise<number> {
  const expiresBefore = new Date(deps.clock.now().getTime() - IDEMPOTENCY_RETENTION_MS);
  const deleted = await deps.db
    .delete(idempotencyKeys)
    .where(lt(idempotencyKeys.createdAt, expiresBefore))
    .returning({ key: idempotencyKeys.key });
  return deleted.length;
}
