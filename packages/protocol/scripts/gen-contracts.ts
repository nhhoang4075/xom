/**
 * Sinh contracts/ từ schema zod:
 * - contracts/openapi.yaml   (OpenAPI 3.1, REST)
 * - contracts/asyncapi.yaml  (AsyncAPI 3.0, WebSocket world + BusEvent)
 * - contracts/schemas/*.json (JSON Schema 2020-12, mỗi schema có tên một file)
 *
 * Chạy: `bun run --filter @xom/protocol gen` hoặc `bun run contracts` ở gốc.
 * Không sửa contracts/ bằng tay.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import { busEventDefs } from "#src/bus/index.ts";
import { busExamples, clientExamples, serverExamples } from "#src/examples.ts";
import { messageDefs, PROTOCOL_VERSION } from "#src/realtime/index.ts";
import { contractRegistry } from "#src/registry.ts";
import { type Endpoint, endpointPath, endpoints, IDEMPOTENCY_HEADER } from "#src/rest/index.ts";
// Load the world collision schemas so `named` registers them (they are not reached from the modules above).
import "#src/world/collision.ts";

export const CONTRACTS_DIR = resolve(import.meta.dir, "../../../contracts");

type Json = Record<string, unknown>;

const pascal = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Đăng ký body/response chưa có tên với tên suy ra từ operationId, để mọi thứ đi qua $ref. */
function registerAnonymous() {
  for (const e of endpoints) {
    if (e.body && !contractRegistry.has(e.body))
      contractRegistry.add(e.body, { id: `${pascal(e.operationId)}Body` });
    if (e.response && !contractRegistry.has(e.response) && !e.contentType)
      contractRegistry.add(e.response, { id: `${pascal(e.operationId)}Response` });
  }
}

function registrySchemas(
  uri: (id: string) => string,
  target: "draft-2020-12" | "draft-7",
): Record<string, Json> {
  const out = z.toJSONSchema(contractRegistry, { uri, target, io: "input", unrepresentable: "any" }) as {
    schemas: Record<string, Json>;
  };
  const sorted: Record<string, Json> = {};
  for (const id of Object.keys(out.schemas).sort()) {
    const s = { ...out.schemas[id] };
    const meta = descriptionOf(id);
    if (meta?.description && !s.description) s.description = meta.description;
    sorted[id] = s;
  }
  return sorted;
}

function descriptionOf(id: string): { description?: string } | undefined {
  // zod 4: registry giữ `_idmap` (id → schema) nội bộ.
  const idmap = (contractRegistry as unknown as { _idmap: Map<string, z.ZodType> })._idmap;
  const schema = idmap.get(id);
  return schema ? contractRegistry.get(schema) : undefined;
}

function stripSchemaHeader(s: Json): Json {
  const { $schema: _a, $id: _b, ...rest } = s;
  return rest;
}

function inlineSchema(schema: z.ZodType): Json {
  return stripSchemaHeader(
    z.toJSONSchema(schema, { target: "draft-2020-12", io: "input", unrepresentable: "any" }) as Json,
  );
}

function refOrInline(schema: z.ZodType): Json {
  const meta = contractRegistry.get(schema);
  return meta ? { $ref: `#/components/schemas/${meta.id}` } : inlineSchema(schema);
}

const STATUS_TEXT: Record<number, string> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "No Content",
  302: "Found",
};
const ERROR_RESPONSES: Record<string, string> = {
  "400": "bad_request / validation_failed / idempotency_key_missing",
  "401": "unauthenticated / token_expired",
  "403": "forbidden",
  "404": "not_found",
  "409": "conflict và lỗi nghiệp vụ (insufficient_funds, handle_taken…)",
  "429": "rate_limited (kèm header Retry-After)",
  "500": "internal",
};

function openApiOperation(e: Endpoint): Json {
  const parameters: Json[] = [];
  for (const [loc, obj] of [
    ["path", e.params],
    ["query", e.query],
  ] as const) {
    if (!obj) continue;
    const js = inlineSchema(obj) as { properties?: Record<string, Json>; required?: string[] };
    for (const [name, schema] of Object.entries(js.properties ?? {})) {
      parameters.push({
        name,
        in: loc,
        required: loc === "path" || (js.required ?? []).includes(name),
        schema,
      });
    }
  }
  if (e.idempotent) {
    parameters.push({
      name: IDEMPOTENCY_HEADER,
      in: "header",
      required: true,
      description: "UUID do client sinh cho mỗi ý định. Gửi lại cùng key thì nhận lại kết quả cũ.",
      schema: { type: "string", minLength: 8, maxLength: 64 },
    });
  }
  const status = e.status ?? (e.response === null ? 204 : 200);
  const responses: Json = {};
  if (e.response === null) responses[String(status)] = { description: STATUS_TEXT[status] ?? "OK" };
  else
    responses[String(status)] = {
      description: STATUS_TEXT[status] ?? "OK",
      content: {
        [e.contentType ?? "application/json"]: {
          schema: e.contentType ? inlineSchema(e.response) : refOrInline(e.response),
        },
      },
    };
  if (e.operationId === "createSpacePurchase" || e.operationId === "upgradeSpaceItem")
    responses["202"] = {
      description: "vote_required: tạo bình chọn",
      content: { "application/json": { schema: refOrInline(e.response as z.ZodType) } },
    };
  for (const code of Object.keys(ERROR_RESPONSES))
    responses[code] = { $ref: `#/components/responses/E${code}` };

  const op: Json = {
    operationId: e.operationId,
    tags: [e.tag],
    summary: e.summary,
    description: [
      `Quyền tối thiểu: ${e.permission}.`,
      e.rateLimit
        ? `Rate limit: ${e.rateLimit.map((r) => `${r.limit}/${r.window}/${r.scope}`).join("; ")}.`
        : "",
      e.notes ?? "",
      e.deprecated ? `Sắp bỏ: dùng \`${e.replacedBy}\` thay thế.` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    "x-xom-auth": e.auth,
  };
  if (e.deprecated) {
    op.deprecated = true;
    op["x-xom-replaced-by"] = e.replacedBy;
  }
  if (e.auth === "user") op.security = [{ bearer: [] }];
  else if (e.auth === "optional") op.security = [{ bearer: [] }, {}];
  else if (e.auth === "refresh") op.security = [{ refreshCookie: [] }];
  else op.security = [];
  if (parameters.length) op.parameters = parameters;
  if (e.body)
    op.requestBody = { required: true, content: { "application/json": { schema: refOrInline(e.body) } } };
  op.responses = responses;
  return op;
}

function buildOpenApi(schemas: Record<string, Json>): Json {
  const paths: Record<string, Json> = {};
  for (const e of endpoints) {
    const p = endpointPath(e).replace(/:([A-Za-z]+)/g, "{$1}");
    paths[p] ??= {};
    (paths[p] as Json)[e.method.toLowerCase()] = openApiOperation(e);
  }
  const errResp = (d: string) => ({
    description: d,
    content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorBody" } } },
  });
  return {
    openapi: "3.1.0",
    jsonSchemaDialect: "https://json-schema.org/draft/2020-12/schema",
    info: {
      title: "Xóm REST API",
      version: "0.1.0",
      description:
        "Sinh tự động từ packages/protocol (bun run contracts). Quy ước: spec/05-api.md. JSON camelCase, thời gian ISO 8601 UTC, phân trang cursor, lỗi dạng ErrorBody.",
    },
    servers: [{ url: "https://api.xom.app" }, { url: "http://localhost:3001" }],
    tags: [...new Set(endpoints.map((e) => e.tag))].map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: {
        bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT (EdDSA, 15 phút)" },
        refreshCookie: { type: "apiKey", in: "cookie", name: "xom_rt" },
      },
      responses: Object.fromEntries(Object.entries(ERROR_RESPONSES).map(([c, d]) => [`E${c}`, errResp(d)])),
      schemas: Object.fromEntries(Object.entries(schemas).map(([id, s]) => [id, stripSchemaHeader(s)])),
    },
  };
}

function buildAsyncApi(schemas: Record<string, Json>): Json {
  const examples: Record<string, unknown> = { ...clientExamples, ...serverExamples };
  const messages: Record<string, Json> = {};
  const worldMsgs: Record<string, Json> = {};
  const busMsgs: Record<string, Json> = {};
  for (const d of messageDefs) {
    const name = d.id.replace(/Message$/, "");
    messages[name] = {
      name: d.type,
      title: d.type,
      summary: d.summary,
      contentType: "application/msgpack",
      payload: { $ref: `#/components/schemas/${d.id}` },
      examples: [{ payload: examples[d.type] }],
      ...(d.audience ? { description: `Ai nhận: ${d.audience}.` } : {}),
      "x-xom-direction": d.direction,
      ...(d.rate ? { "x-xom-rate": d.rate } : {}),
      ...(d.ack ? { "x-xom-ack": true } : {}),
    };
    worldMsgs[name] = { $ref: `#/components/messages/${name}` };
  }
  for (const d of busEventDefs) {
    messages[d.id] = {
      name: d.type,
      title: d.type,
      summary: d.summary,
      contentType: "application/json",
      payload: { $ref: `#/components/schemas/${d.id}` },
      examples: [{ payload: (busExamples as Record<string, unknown>)[d.type] }],
      "x-xom-producer": d.producer,
    };
    busMsgs[d.id] = { $ref: `#/components/messages/${d.id}` };
  }
  const opMsgs = (dir: "c2s" | "s2c") =>
    messageDefs
      .filter((d) => d.direction === dir)
      .map((d) => ({ $ref: `#/channels/world/messages/${d.id.replace(/Message$/, "")}` }));
  return {
    asyncapi: "3.0.0",
    info: {
      title: "Xóm realtime + EventBus",
      version: `${PROTOCOL_VERSION}.0.0`,
      description:
        "Sinh tự động từ packages/protocol. World: WebSocket binary, mỗi frame một message MessagePack, phân biệt bằng `type`. EventBus: Redis Stream `bus:activity`, field `type` + `payload` (JSON). Spec: spec/04-realtime.md.",
    },
    defaultContentType: "application/msgpack",
    servers: {
      world: {
        host: "world.xom.app",
        protocol: "wss",
        pathname: "/ws",
        description: "Mở bằng ?token=<connectionToken> (POST /v1/connection-tokens).",
      },
      bus: { host: "redis.railway.internal:6379", protocol: "redis", description: "Mạng riêng Railway." },
    },
    channels: {
      world: { address: "/ws", servers: [{ $ref: "#/servers/world" }], messages: worldMsgs },
      busActivity: { address: "bus:activity", servers: [{ $ref: "#/servers/bus" }], messages: busMsgs },
    },
    operations: {
      receiveClientMessages: {
        action: "receive",
        summary: "World nhận từ client",
        channel: { $ref: "#/channels/world" },
        messages: opMsgs("c2s"),
      },
      sendServerMessages: {
        action: "send",
        summary: "World gửi xuống client",
        channel: { $ref: "#/channels/world" },
        messages: opMsgs("s2c"),
      },
      publishBusEvents: {
        action: "send",
        summary: "api/world/collab/worker ghi BusEvent (XADD)",
        channel: { $ref: "#/channels/busActivity" },
        messages: busEventDefs.map((d) => ({ $ref: `#/channels/busActivity/messages/${d.id}` })),
      },
    },
    components: {
      schemas: Object.fromEntries(Object.entries(schemas).map(([id, s]) => [id, stripSchemaHeader(s)])),
      messages,
    },
  };
}

function yaml(doc: Json): string {
  const header = "# SINH TỰ ĐỘNG từ packages/protocol (bun run contracts). Không sửa tay.\n";
  return `${header}${Bun.YAML.stringify(doc, null, 2)}\n`;
}

/** Trả về map đường dẫn (tương đối với contracts/) → nội dung. Không ghi đĩa. */
export function generateContracts(): Map<string, string> {
  registerAnonymous();
  const files = new Map<string, string>();
  const openapiSchemas = registrySchemas((id) => `#/components/schemas/${id}`, "draft-2020-12");
  const asyncSchemas = registrySchemas((id) => `#/components/schemas/${id}`, "draft-7");
  const fileSchemas = registrySchemas((id) => `${id}.json`, "draft-2020-12");
  files.set("openapi.yaml", yaml(buildOpenApi(openapiSchemas)));
  files.set("asyncapi.yaml", yaml(buildAsyncApi(asyncSchemas)));
  for (const [id, s] of Object.entries(fileSchemas))
    files.set(`schemas/${id}.json`, `${JSON.stringify(s, null, 2)}\n`);
  return files;
}

export function writeContracts(dir = CONTRACTS_DIR): number {
  const files = generateContracts();
  const schemasDir = join(dir, "schemas");
  mkdirSync(schemasDir, { recursive: true });
  for (const f of readdirSync(schemasDir)) if (!files.has(`schemas/${f}`)) rmSync(join(schemasDir, f));
  for (const [rel, content] of files) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  }
  return files.size;
}

if (import.meta.main) {
  const n = writeContracts();
  console.log(`contracts: đã ghi ${n} file vào ${CONTRACTS_DIR}`);
}
