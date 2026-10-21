import type { Db } from "@xom/db";
import { idempotencyKeys } from "@xom/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { AppError } from "./errors.ts";
import { canonicalJson, sha256Hex } from "./hash.ts";

export type IdempotencyParams = {
  db: Db;
  userId: string;
  key: string;
  operationId: string;
  body: unknown;
};

export type StoredResponse = {
  statusCode: number;
  response: unknown;
};

function extractPgCode(err: unknown): string {
  if (typeof err !== "object" || err === null) return "";
  const e = err as { errno?: string; code?: string; cause?: { errno?: string; code?: string } };
  return e.cause?.errno ?? e.cause?.code ?? e.errno ?? e.code ?? "";
}

/**
 * Kiểm tra và giữ chỗ idempotency key trong Postgres (spec/05 §5, spec/06 §2).
 * Trả về `StoredResponse` nếu request đã hoàn thành trước đó (cần phát lại).
 * Trả về `null` nếu giữ chỗ thành công (request đầu tiên, được phép chạy handler).
 * Ném `idempotency_conflict` nếu cùng key nhưng khác endpoint hoặc khác body.
 * Chờ tối đa 5 giây nếu có request song song đang giữ cùng key.
 */
export async function reserveIdempotency(params: IdempotencyParams): Promise<StoredResponse | null> {
  const { db, userId, key, operationId, body } = params;
  if (!key || key.length < 8 || key.length > 64) {
    throw new AppError("idempotency_key_missing", "Header Idempotency-Key phải từ 8 đến 64 ký tự.");
  }

  const bodyHash = await sha256Hex(canonicalJson(body ?? null));

  try {
    await db.insert(idempotencyKeys).values({
      userId,
      key,
      operationId,
      bodyHash,
      statusCode: null,
      response: null,
      completedAt: null,
    });
    // Giữ chỗ thành công: request đầu tiên
    return null;
  } catch (err: unknown) {
    const code = extractPgCode(err);
    if (code !== "23505") throw err;

    // Đọc dòng hiện có
    const [existing] = await db
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)));

    if (!existing) {
      // Trường hợp hiếm: request trước vừa rollback/xoá
      return reserveIdempotency(params);
    }

    // Kiểm tra conflict: khác operationId hoặc khác bodyHash
    if (existing.operationId !== operationId || existing.bodyHash !== bodyHash) {
      throw new AppError(
        "idempotency_conflict",
        "Khoá Idempotency-Key đã được dùng cho thao tác khác hoặc nội dung khác.",
      );
    }

    // Nếu đã hoàn thành: phát lại response
    if (existing.completedAt && existing.statusCode !== null) {
      return {
        statusCode: existing.statusCode,
        response: existing.response,
      };
    }

    // Nếu đang chạy: có request song song đang giữ chỗ. Thăm dò tối đa 5s (50 lần x 100ms)
    for (let i = 0; i < 50; i++) {
      await new Promise((r) => setTimeout(r, 100));
      const [poll] = await db
        .select()
        .from(idempotencyKeys)
        .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)));

      if (!poll) {
        // Request song song bị lỗi/rollback
        return reserveIdempotency(params);
      }
      if (poll.completedAt && poll.statusCode !== null) {
        return {
          statusCode: poll.statusCode,
          response: poll.response,
        };
      }
    }

    throw new AppError("conflict", "Yêu cầu trước đó đang được xử lý. Hãy thử lại sau.");
  }
}

/**
 * Cập nhật kết quả khi thao tác hoàn thành.
 */
export async function completeIdempotency(
  db: Db,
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

/**
 * Giải phóng giữ chỗ nếu thao tác gặp lỗi (để client có thể thử lại).
 */
export async function clearIdempotency(db: Db, userId: string, key: string): Promise<void> {
  await db
    .delete(idempotencyKeys)
    .where(
      and(
        eq(idempotencyKeys.userId, userId),
        eq(idempotencyKeys.key, key),
        isNull(idempotencyKeys.completedAt),
      ),
    );
}
