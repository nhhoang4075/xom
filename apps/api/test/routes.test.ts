// Every Nest route must be a contract endpoint at the same method and URL (version included), so a handler can
// never drift from packages/protocol: e.g. a v2 handler registered under /v1, or an absolute path under /v1.
import "reflect-metadata";
import { describe, expect, test } from "bun:test";
import { endpoints } from "@xom/protocol";
import { API_CONTROLLERS } from "#src/app.ts";
import { endpointKey, nestRoutes } from "#src/shared/route-endpoint.ts";

describe("routes match the contract", () => {
  const contractUrls = new Set(endpoints.map(endpointKey));
  const routes = nestRoutes(API_CONTROLLERS).map((r) => r.key);

  test("found the routes", () => {
    expect(routes.length).toBeGreaterThan(10);
  });

  test("every route is a contract endpoint (method + versioned URL)", () => {
    const unknown = routes.filter((r) => !contractUrls.has(r));
    expect(unknown).toEqual([]);
  });

  test("no route is registered twice", () => {
    expect(new Set(routes).size).toBe(routes.length);
  });
});
