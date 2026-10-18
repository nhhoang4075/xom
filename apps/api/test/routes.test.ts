// Every Nest route must be a contract endpoint at the same method and URL (version included), so a handler can
// never drift from packages/protocol: e.g. a v2 handler registered under /v1, or an absolute path under /v1.
import "reflect-metadata";
import { describe, expect, test } from "bun:test";
import { RequestMethod, VERSION_NEUTRAL } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA, VERSION_METADATA } from "@nestjs/common/constants";
import { DEFAULT_API_VERSION, endpointPath, endpoints } from "@xom/protocol";
import { API_CONTROLLERS } from "#src/app.ts";

const join = (...parts: string[]) =>
  `/${parts
    .flatMap((p) => p.split("/"))
    .filter(Boolean)
    .join("/")}`;

/** Routes Nest will register, read from the decorators' metadata: `GET /v1/me`… */
function nestRoutes(): string[] {
  const out: string[] = [];
  for (const ctrl of API_CONTROLLERS) {
    const base = (Reflect.getMetadata(PATH_METADATA, ctrl) as string | undefined) ?? "";
    const ctrlVersion = Reflect.getMetadata(VERSION_METADATA, ctrl);
    for (const name of Object.getOwnPropertyNames(ctrl.prototype)) {
      const handler = (ctrl.prototype as unknown as Record<string, object>)[name] as object;
      const path = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
      if (name === "constructor" || path === undefined) continue;
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
      const version =
        Reflect.getMetadata(VERSION_METADATA, handler) ?? ctrlVersion ?? String(DEFAULT_API_VERSION);
      const prefix = version === VERSION_NEUTRAL ? "" : `v${version}`;
      out.push(`${method} ${join(prefix, base, path)}`);
    }
  }
  return out;
}

describe("routes match the contract", () => {
  const contractUrls = new Set(endpoints.map((e) => `${e.method} ${endpointPath(e)}`));
  const routes = nestRoutes();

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
