import { type Configuration, Hocuspocus } from "@hocuspocus/server";
import bunAdapter from "crossws/adapters/bun";

type ClientConnection = ReturnType<Hocuspocus["handleConnection"]>;

export const refuseEveryConnection: Partial<Configuration> = {
  async onAuthenticate() {
    throw new Error("Authentication is not available");
  },
};

export function startCollab({ port, hooks }: { port: number; hooks: Partial<Configuration> }) {
  const hocuspocus = new Hocuspocus(hooks);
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
    fetch(request, bunServer) {
      if (request.headers.get("upgrade") === "websocket") return sockets.handleUpgrade(request, bunServer);
      return new Response("ok");
    },
  });
  return {
    port: server.port,
    async shutdown() {
      hocuspocus.closeConnections();
      await server.stop(true);
    },
  };
}
