import { createHash, timingSafeEqual } from "node:crypto";
import { boardDocName } from "@xom/core/rules/collab-doc-name";

export const INTERNAL_SECRET_HEADER = "x-collab-internal-secret";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const CONNECTIONS = new RegExp(`^/internal/board-docs/(${UUID})/(${UUID})/connections$`);
const COPY = new RegExp(`^/internal/board-docs/(${UUID})/(${UUID})/copy$`);
const REMOVE = new RegExp(`^/internal/board-docs/(${UUID})/(${UUID})$`);

export interface InternalBoardOps {
  connections(documentName: string): { count: number; userIds: string[] };
  copy(input: { spaceId: string; fromBoardPageId: string; toBoardPageId: string }): Promise<void>;
  remove(input: { spaceId: string; boardPageId: string }): Promise<void>;
}

function sameSecret(given: string | null, expected: string): boolean {
  const a = createHash("sha256")
    .update(given ?? "")
    .digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b) && given !== null;
}

const json = (status: number, body: unknown) => Response.json(body, { status });

export function internalRoutes(secret: string | undefined, ops: InternalBoardOps) {
  return async function handle(request: Request): Promise<Response | null> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/internal/")) return null;
    if (!secret || !sameSecret(request.headers.get(INTERNAL_SECRET_HEADER), secret))
      return json(401, { error: "unauthorized" });
    const connections = CONNECTIONS.exec(url.pathname);
    if (request.method === "GET" && connections) {
      const [, spaceId = "", pageId = ""] = connections;
      const { count, userIds } = ops.connections(boardDocName(spaceId, pageId));
      return json(200, { connections: count, userIds });
    }
    const copy = COPY.exec(url.pathname);
    if (request.method === "POST" && copy) {
      const [, spaceId = "", fromBoardPageId = ""] = copy;
      const body = (await request.json().catch(() => null)) as { toBoardPageId?: unknown } | null;
      const to = body?.toBoardPageId;
      if (typeof to !== "string" || !new RegExp(`^${UUID}$`).test(to))
        return json(400, { error: "bad_request" });
      await ops.copy({ spaceId, fromBoardPageId, toBoardPageId: to });
      return new Response(null, { status: 204 });
    }
    const remove = REMOVE.exec(url.pathname);
    if (request.method === "DELETE" && remove) {
      const [, spaceId = "", boardPageId = ""] = remove;
      await ops.remove({ spaceId, boardPageId });
      return new Response(null, { status: 204 });
    }
    return json(404, { error: "not_found" });
  };
}
