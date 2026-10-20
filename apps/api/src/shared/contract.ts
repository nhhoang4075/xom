import { type Endpoint, type EndpointMap, endpointById, type OperationId } from "@xom/protocol";
import { AppError } from "@xom/services";
import type { z } from "zod";

/** Phần request mà một endpoint có thể khai báo schema. */
type RequestPart = "params" | "query" | "body";

/** Schema của phần `K` trong endpoint `E`, hoặc `never` nếu endpoint không khai báo phần đó. */
type SchemaOf<E, K extends RequestPart | "response"> = E extends { [P in K]: infer S extends z.ZodType }
  ? S
  : never;

/**
 * Bộ kiểm tra của một endpoint: chỉ có `params` / `query` / `body` khi endpoint khai báo schema tương ứng (gọi phần không có là lỗi biên dịch),
 * mỗi hàm trả `z.output` của đúng schema; `response` chỉ có khi endpoint trả JSON.
 */
export type ContractOf<E> = {
  [K in RequestPart as [SchemaOf<E, K>] extends [never] ? never : K]: (
    data: unknown,
  ) => z.output<SchemaOf<E, K>>;
} & ([SchemaOf<E, "response">] extends [never]
  ? unknown
  : {
      /**
       * Chỉ để kiểm kiểu lúc biên dịch: nhận `z.input` của schema response và trả lại nguyên giá trị.
       * Kiểm tra lúc chạy (và bỏ trường thừa) do `ResponseContractInterceptor` làm cho mọi endpoint.
       */
      response: (data: z.input<SchemaOf<E, "response">>) => z.input<SchemaOf<E, "response">>;
    });

/**
 * Lấy bộ kiểm tra `params` / `query` / `body` của một endpoint theo `operationId` trong bảng endpoint của `@xom/protocol`.
 * Kiểu suy ra từ `operationId` (không ghi tay): gõ sai `operationId` hoặc dùng sai kiểu thì `bun run typecheck` báo lỗi.
 * Nhờ vậy route không bao giờ kiểm tra khác với contract (và `openapi.yaml`). Ném lỗi nếu `operationId` chưa khai báo (spec/05, "Contract trước, code sau").
 */
export function contract<Op extends OperationId>(operationId: Op): ContractOf<EndpointMap[Op]> {
  const e: Endpoint = endpointById(operationId);
  const run = (schema: z.ZodType | undefined, what: RequestPart, data: unknown) => {
    if (!schema) throw new Error(`${operationId} has no ${what} schema`);
    return parse(schema, data);
  };
  return {
    params: (data: unknown) => run(e.params, "params", data),
    query: (data: unknown) => run(e.query, "query", data),
    body: (data: unknown) => run(e.body, "body", data),
    response: (data: unknown) => data,
  } as unknown as ContractOf<EndpointMap[Op]>;
}

/** Kiểm tra dữ liệu bằng schema zod của protocol; sai thì ném `validation_failed` (HTTP 400) kèm danh sách lỗi `issues` (đường dẫn và thông điệp). */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  throw new AppError("validation_failed", "Dữ liệu gửi lên không hợp lệ.", {
    issues: r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
  });
}
