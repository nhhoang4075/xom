// ResponseContractInterceptor: checks the JSON response against the route's contract response schema
// (GET /v1/health → `{ ok: true, version: string }`), strips extra fields, and lets 204/302 endpoints through untouched.
import "reflect-metadata";
import { describe, expect, test } from "bun:test";
import { Controller, type ExecutionContext, Get, Post } from "@nestjs/common";
import { firstValueFrom, of } from "rxjs";
import { ResponseContractInterceptor } from "#src/shared/response-contract.interceptor.ts";

@Controller()
class FakeOps {
  @Get("health")
  health() {}
  @Get("not-in-contract")
  unknown() {}
}

@Controller("auth")
class FakeAuth {
  @Post("logout")
  logout() {}
}

const ctx = (controller: object, handler: object) =>
  ({
    getType: () => "http",
    getClass: () => controller,
    getHandler: () => handler,
  }) as unknown as ExecutionContext;

const run = (controller: object, handler: object, data: unknown) =>
  firstValueFrom(
    new ResponseContractInterceptor().intercept(ctx(controller, handler), { handle: () => of(data) }),
  );

describe("ResponseContractInterceptor", () => {
  test("passes a valid response and strips fields outside the contract", async () => {
    const out = await run(FakeOps, FakeOps.prototype.health, { ok: true, version: "1.2.3", secret: "x" });
    expect(out).toEqual({ ok: true, version: "1.2.3" });
  });

  test("a response that breaks the contract becomes a plain Error (ErrorFilter → 500 internal), without the data", async () => {
    const err = await run(FakeOps, FakeOps.prototype.health, { ok: false, version: "secret-value" }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain("health");
    expect((err as Error).message).not.toContain("secret-value");
  });

  test("an endpoint without a response schema (204) passes through unchanged", async () => {
    expect(await run(FakeAuth, FakeAuth.prototype.logout, undefined)).toBeUndefined();
  });

  test("a route outside the contract is refused", () => {
    expect(() => run(FakeOps, FakeOps.prototype.unknown, {})).toThrow(/not in the contract/);
  });
});
