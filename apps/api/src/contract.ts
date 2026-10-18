import { endpoints } from "@xom/protocol";
import type { z } from "zod";
import { parse } from "./http.ts";

/**
 * Lấy bộ kiểm tra `params` / `query` / `body` / `response` của một endpoint theo `operationId` trong bảng endpoint của `@xom/protocol`.
 * Nhờ vậy route không bao giờ kiểm tra khác với contract (và `openapi.yaml`). Người gọi nêu kiểu mong đợi `T` (DTO từ `@xom/services`). Ném lỗi nếu `operationId` chưa khai báo (spec/05, "Contract trước, code sau").
 */
export function contract(operationId: string) {
  const e = endpoints.find((x) => x.operationId === operationId);
  if (!e) throw new Error(`Unknown operationId ${operationId}: define it in packages/protocol first`);
  const run = <T>(schema: z.ZodType | undefined, what: string, data: unknown): T => {
    if (!schema) throw new Error(`${operationId} has no ${what} schema`);
    return parse(schema, data) as T;
  };
  return {
    params: <T = Record<string, string>>(data: unknown) => run<T>(e.params, "params", data),
    query: <T = Record<string, string | undefined>>(data: unknown) => run<T>(e.query, "query", data),
    body: <T>(data: unknown) => run<T>(e.body, "body", data),
    /** Kiểm tra chính response của mình theo contract, để phát hiện lệch giữa services và protocol. */
    response: <T>(data: T): T => (e.response ? (e.response.parse(data) as T) : data),
  };
}
