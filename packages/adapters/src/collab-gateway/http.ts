import type { CollabGateway } from "@xom/core/ports/collab-gateway";

export const COLLAB_SECRET_HEADER = "x-collab-internal-secret";
export const COLLAB_INTERNAL_TIMEOUT_MS = 3000;

export class HttpCollabGateway implements CollabGateway {
  private readonly base: string;

  constructor(
    baseUrl: string,
    private readonly secret: string,
    private readonly timeoutMs = COLLAB_INTERNAL_TIMEOUT_MS,
  ) {
    this.base = new URL(baseUrl).origin;
  }

  async openConnections(spaceId: string, boardPageId: string): Promise<number> {
    const res = await this.call("GET", `/internal/board-docs/${spaceId}/${boardPageId}/connections`);
    const body = (await res.json()) as { connections?: unknown };
    if (typeof body.connections !== "number" || !Number.isInteger(body.connections) || body.connections < 0)
      throw new Error("apps/collab answered with a bad connection count");
    return body.connections;
  }

  async copyBoardDocument(input: {
    spaceId: string;
    fromBoardPageId: string;
    toBoardPageId: string;
  }): Promise<void> {
    await this.call("POST", `/internal/board-docs/${input.spaceId}/${input.fromBoardPageId}/copy`, {
      toBoardPageId: input.toBoardPageId,
    });
  }

  async deleteBoardDocument(input: { spaceId: string; boardPageId: string }): Promise<void> {
    await this.call("DELETE", `/internal/board-docs/${input.spaceId}/${input.boardPageId}`);
  }

  private async call(method: string, path: string, json?: unknown): Promise<Response> {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: {
        [COLLAB_SECRET_HEADER]: this.secret,
        ...(json === undefined ? {} : { "content-type": "application/json" }),
      },
      body: json === undefined ? null : JSON.stringify(json),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) throw new Error(`apps/collab answered ${res.status} to ${method} ${path.split("/")[2]}`);
    return res;
  }
}
