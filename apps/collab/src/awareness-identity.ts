import type { beforeHandleAwarenessPayload, Connection, Document } from "@hocuspocus/server";

type Owner = { userId: string; connection: Connection };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function awarenessIdentity() {
  const documents = new WeakMap<Document, Map<number, Owner>>();
  return async function beforeHandleAwareness({
    connection,
    context,
    document,
    states,
    removedClients,
  }: beforeHandleAwarenessPayload) {
    if (!connection) return;
    const { userId, name } = context as { userId: string; name: string };
    const owners = documents.get(document) ?? new Map<number, Owner>();
    documents.set(document, owners);
    const isForeign = (clientId: number) => {
      const owner = owners.get(clientId);
      if (!owner) return false;
      if (owner.userId !== userId) return true;
      return owner.connection !== connection && document.hasConnection(owner.connection);
    };
    for (const clientId of removedClients) if (isForeign(clientId)) removedClients.delete(clientId);
    for (const [clientId, state] of states) {
      if (!isRecord(state) || isForeign(clientId)) {
        states.delete(clientId);
        continue;
      }
      owners.set(clientId, { userId, connection });
      if ("user" in state) state.user = { ...(isRecord(state.user) ? state.user : {}), userId, name };
    }
  };
}
