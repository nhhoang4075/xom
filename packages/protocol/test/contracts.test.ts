import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { CONTRACTS_DIR, generateContracts } from "#scripts/gen-contracts.ts";
import { endpointById } from "#src/rest/index.ts";

test("contracts/ matches the schemas (run `bun run contracts` if it is red)", async () => {
  const files = generateContracts();
  const onDisk = readdirSync(join(CONTRACTS_DIR, "schemas")).map((f) => `schemas/${f}`);
  expect(onDisk.sort()).toEqual([...files.keys()].filter((k) => k.startsWith("schemas/")).sort());
  for (const [rel, content] of files) {
    const disk = await Bun.file(join(CONTRACTS_DIR, rel)).text();
    expect({ rel, same: disk === content }).toEqual({ rel, same: true });
  }
});

test("the space purchase contract has a 409 conflict and no vote-creation response", () => {
  const document = Bun.YAML.parse(generateContracts().get("openapi.yaml") as string) as {
    paths: Record<string, { post: { responses: Record<string, unknown> } }>;
  };
  const responses = document.paths["/v1/spaces/{spaceId}/purchases"]?.post.responses;
  expect(responses).toHaveProperty("201");
  expect(responses).toHaveProperty("409");
  expect(responses).not.toHaveProperty("202");
});

test("x-xom-* fields hold only machine values (ASCII codes, numbers, booleans), no prose", () => {
  const bad: string[] = [];
  const check = (path: string, v: unknown) => {
    if (typeof v === "number" || typeof v === "boolean") return;
    if (typeof v === "string") {
      if (!/^[A-Za-z0-9_.:-]+$/.test(v)) bad.push(`${path} = ${JSON.stringify(v)}`);
      return;
    }
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) check(`${path}.${k}`, x);
    else bad.push(`${path} = ${JSON.stringify(v)}`);
  };
  const walk = (path: string, node: unknown) => {
    if (!node || typeof node !== "object") return;
    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith("x-xom-")) check(`${path}.${k}`, v);
      else walk(`${path}.${k}`, v);
    }
  };
  const files = generateContracts();
  for (const name of ["openapi.yaml", "asyncapi.yaml"]) walk(name, Bun.YAML.parse(files.get(name) as string));
  expect(bad).toEqual([]);
});

test("OpenAPI exposes structured endpoint rate limits", () => {
  const openapi = Bun.YAML.parse(generateContracts().get("openapi.yaml") as string) as {
    paths: Record<string, Record<string, { "x-xom-rate-limit"?: unknown }>>;
  };
  expect(openapi.paths["/v1/auth/email/start"]?.post?.["x-xom-rate-limit"]).toEqual(
    endpointById("startEmailLogin").rateLimit,
  );
});
