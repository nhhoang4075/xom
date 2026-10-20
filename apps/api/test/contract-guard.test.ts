// A handler must not skip request validation: for every route whose contract endpoint declares params, query or body,
// the handler source has to call `contract("<that route's own operationId>")` and use the matching `.params(` / `.query(` /
// `.body(`. Responses are checked at runtime by ResponseContractInterceptor, so they are not checked here.
import "reflect-metadata";
import { describe, expect, test } from "bun:test";
import { API_CONTROLLERS } from "#src/app.ts";
import { endpointOfRoute, nestRoutes } from "#src/shared/route-endpoint.ts";

const PARTS = ["params", "query", "body"] as const;

/** Problems in one handler's source: missing `contract("<op>")` calls for each declared request part. */
function missingValidation(source: string, operationId: string, parts: readonly string[]): string[] {
  const call = `contract("${operationId}")`;
  const problems: string[] = [];
  for (const part of parts) {
    const used = source.split(call).slice(1);
    if (!used.some((rest) => rest.trimStart().startsWith(`.${part}(`))) problems.push(`${call}.${part}(…)`);
  }
  return problems;
}

describe("handlers validate their request with the contract", () => {
  const routes = nestRoutes(API_CONTROLLERS);

  test("found the routes", () => {
    expect(routes.length).toBeGreaterThan(10);
  });

  test("every handler with params/query/body calls contract(<its operationId>) for each of them", () => {
    const failures: string[] = [];
    let checked = 0;
    for (const r of routes) {
      const e = endpointOfRoute(r.controller, r.handler);
      if (!e) continue; // routes.test.ts reports routes outside the contract
      const parts = PARTS.filter((p) => e[p] !== undefined);
      if (parts.length === 0) continue;
      checked++;
      for (const p of missingValidation(r.handler.toString(), e.operationId, parts))
        failures.push(`${r.controller.name}.${r.name} (${r.key}) is missing ${p}`);
    }
    expect(checked).toBeGreaterThan(10);
    expect(failures).toEqual([]);
  });

  test("the check itself catches a skipped or wrong call", () => {
    expect(missingValidation(`const b = contract("updateMe").body(req.body);`, "updateMe", ["body"])).toEqual(
      [],
    );
    expect(missingValidation(`const b = req.body;`, "updateMe", ["body"])).toEqual([
      `contract("updateMe").body(…)`,
    ]);
    expect(missingValidation(`contract("getMe").body(req.body)`, "updateMe", ["body"])).toEqual([
      `contract("updateMe").body(…)`,
    ]);
    expect(
      missingValidation(
        `contract("listMembers").params(p); contract("listMembers").query(q)`,
        "listMembers",
        ["params", "query"],
      ),
    ).toEqual([]);
  });
});
