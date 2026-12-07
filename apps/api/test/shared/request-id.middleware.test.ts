import { expect, test } from "bun:test";
import type { IdGenerator } from "@xom/core/ports/id";
import type { NextFunction, Request, Response } from "express";
import { REQUEST_ID_HEADER, requestIdMiddleware } from "#src/shared/request-id.middleware.ts";

function runMiddleware(header: string | undefined, generatedId: string) {
  let uuidCalls = 0;
  let responseId: string | number | readonly string[] | undefined;
  let nextCalls = 0;
  const ids: Pick<IdGenerator, "uuid"> = {
    uuid: () => {
      uuidCalls++;
      return generatedId;
    },
  };
  const req = {
    header: () => header,
    headers: {},
  } as unknown as Request;
  const res = {
    setHeader: (_name: string, value: string | number | readonly string[]) => {
      responseId = value;
    },
  } as unknown as Response;
  const next = (() => {
    nextCalls++;
  }) as NextFunction;

  requestIdMiddleware(ids)(req, res, next);
  return { req, responseId, uuidCalls, nextCalls };
}

test("request id middleware preserves a valid client id", () => {
  const result = runMiddleware("client_req-123", "generated-id");
  expect(result.req.headers[REQUEST_ID_HEADER]).toBe("client_req-123");
  expect(result.responseId).toBe("client_req-123");
  expect(result.uuidCalls).toBe(0);
  expect(result.nextCalls).toBe(1);
});

test("request id middleware uses IdGenerator for a missing or invalid id", () => {
  for (const header of [undefined, "invalid@format!"]) {
    const result = runMiddleware(header, "uuid-from-id-generator");
    expect(result.req.headers[REQUEST_ID_HEADER]).toBe("uuid-from-id-generator");
    expect(result.responseId).toBe("uuid-from-id-generator");
    expect(result.uuidCalls).toBe(1);
    expect(result.nextCalls).toBe(1);
  }
});
