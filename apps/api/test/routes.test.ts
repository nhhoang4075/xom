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
