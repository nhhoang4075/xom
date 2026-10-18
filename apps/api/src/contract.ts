import { endpoints } from "@xom/protocol";
import type { z } from "zod";
import { parse } from "./http.ts";

/**
 * Validators taken from the protocol endpoint table by operationId, so a route can never validate
 * against something other than what the contract (and openapi.yaml) says.
 * The caller states the expected shape `T` (from the DTO types in @xom/services).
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
    /** Check our own response against the contract (catches drift between services and protocol). */
    response: <T>(data: T): T => (e.response ? (e.response.parse(data) as T) : data),
  };
}
