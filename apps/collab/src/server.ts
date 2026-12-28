import { type Configuration, Hocuspocus } from "@hocuspocus/server";
import { meetupOccurrencePrefix } from "@xom/core/rules";
import { noteDocName } from "@xom/core/rules/collab-doc-name";
import bunAdapter from "crossws/adapters/bun";
import * as Y from "yjs";

type ClientConnection = ReturnType<Hocuspocus["handleConnection"]>;

export const refuseEveryConnection: Partial<Configuration> = {
  async onAuthenticate() {
    throw new Error("Authentication is not available");
  },
};

type InternalHandler = (request: Request) => Promise<Response | null>;

export function startCollab({
  port,
  hooks,
  internal,
}: {
  port: number;
  hooks: Partial<Configuration>;
  internal?: InternalHandler;
}) {
  let allDocumentsUnloaded: (() => void) | undefined;
  const hocuspocus = new Hocuspocus({
    ...hooks,
    async afterUnloadDocument(payload) {
      try {
        await hooks.afterUnloadDocument?.(payload);
      } finally {
        if (payload.instance.getDocumentsCount() === 0) allDocumentsUnloaded?.();
      }
    },
  });
  const clients = new Map<string, ClientConnection>();
  const sockets = bunAdapter({
    hooks: {
      open(peer) {
        const socket = {
          get readyState() {
            return peer.websocket.readyState ?? WebSocket.CLOSED;
          },
          send: (data: Uint8Array) => {
            peer.send(data);
          },
          close: (code?: number, reason?: string) => peer.close(code, reason),
        };
        clients.set(peer.id, hocuspocus.handleConnection(socket, peer.request as Request));
      },
      message(peer, message) {
        clients.get(peer.id)?.handleMessage(message.uint8Array());
      },
      close(peer, event) {
        clients.get(peer.id)?.handleClose({ code: event.code ?? 1000, reason: event.reason ?? "" });
        clients.delete(peer.id);
      },
    },
  });
  const server = Bun.serve({
    port,
    websocket: sockets.websocket,
    async fetch(request, bunServer) {
      if (request.headers.get("upgrade") === "websocket") return sockets.handleUpgrade(request, bunServer);
      try {
        const answered = await internal?.(request);
        if (answered) return answered;
      } catch (error) {
        console.error("[collab] internal route failed", error instanceof Error ? error.message : error);
        return new Response("internal error", { status: 500 });
      }
      if (new URL(request.url).pathname.startsWith("/internal/"))
        return new Response("not found", { status: 404 });
      return new Response("ok");
    },
  });
  const closeDocuments = (prefix: string, reason: string): number => {
    let closed = 0;
    for (const [name, document] of hocuspocus.documents) {
      if (!name.startsWith(prefix)) continue;
      for (const connection of document.getConnections()) {
        connection.close({ code: 4403, reason });
        closed++;
      }
    }
    return closed;
  };
  let shutdown: Promise<void> | undefined;
  return {
    port: server.port ?? 0,
    connectionUsers(documentName: string): { count: number; userIds: string[] } {
      const connections = hocuspocus.documents.get(documentName)?.getConnections() ?? [];
      const userIds = new Set<string>();
      for (const connection of connections)
        if (typeof connection.context?.userId === "string") userIds.add(connection.context.userId);
      return { count: connections.length, userIds: [...userIds] };
    },
    liveState(documentName: string): Uint8Array | null {
      const document = hocuspocus.documents.get(documentName);
      return document ? Y.encodeStateAsUpdate(document) : null;
    },
    closeSpace: (spaceId: string, reason: string) => closeDocuments(`space/${spaceId}/`, reason),
    closeMinutes: (spaceId: string, meetupId: string, reason: string) =>
      closeDocuments(noteDocName(spaceId, meetupOccurrencePrefix(meetupId)), reason),
    closeUser(spaceId: string, userId: string, reason: string): number {
      const prefix = `space/${spaceId}/`;
      let closed = 0;
      for (const [name, document] of hocuspocus.documents) {
        if (!name.startsWith(prefix)) continue;
        for (const connection of document.getConnections()) {
          if (connection.context?.userId !== userId) continue;
          connection.close({ code: 4403, reason });
          closed++;
        }
      }
      return closed;
    },
    shutdown() {
      shutdown ??= (async () => {
        const unloaded = new Promise<void>((resolve) => {
          allDocumentsUnloaded = resolve;
        });
        hocuspocus.closeConnections();
        await server.stop(true);
        hocuspocus.flushPendingStores();
        if (hocuspocus.getDocumentsCount() > 0) await unloaded;
        allDocumentsUnloaded = undefined;
      })();
      return shutdown;
    },
  };
}
