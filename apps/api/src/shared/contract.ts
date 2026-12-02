import { type Endpoint, type EndpointMap, endpointById, type OperationId } from "@xom/protocol";
import { AppError } from "@xom/services";
import type { z } from "zod";

type RequestPart = "params" | "query" | "body";

type SchemaOf<E, K extends RequestPart | "response"> = E extends { [P in K]: infer S extends z.ZodType }
  ? S
  : never;

export type ContractOf<E> = {
  [K in RequestPart as [SchemaOf<E, K>] extends [never] ? never : K]: (
    data: unknown,
  ) => z.output<SchemaOf<E, K>>;
} & ([SchemaOf<E, "response">] extends [never]
  ? unknown
  : {
      response: (data: z.input<SchemaOf<E, "response">>) => z.input<SchemaOf<E, "response">>;
    });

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

export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  throw new AppError("validation_failed", "Dữ liệu gửi lên không hợp lệ.", {
    issues: r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
  });
}
