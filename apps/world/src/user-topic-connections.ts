import type { UserTopic, UserTopicHandle } from "@xom/core/ports/user-topic";
import type { ServerMessage } from "@xom/protocol";
import type { Conn } from "./connection.ts";

type Entry = {
  userId: string;
  connections: Set<Conn>;
  handle?: UserTopicHandle;
  tail: Promise<void>;
};

export function createUserTopicConnections(
  userTopic: UserTopic,
  encode: (message: ServerMessage) => Uint8Array | null,
  sendBytes: (conn: Conn, bytes: Uint8Array) => void,
) {
  const entries = new Map<string, Entry>();
  const userConns = new Map<string, Set<Conn>>();

  const schedule = (entry: Entry): Promise<void> => {
    const task = entry.tail.then(async () => {
      if (entry.connections.size > 0 && !entry.handle) {
        entry.handle = await userTopic.subscribe(entry.userId, (message) => {
          const bytes = encode(message);
          if (!bytes) return;
          for (const conn of entry.connections) sendBytes(conn, bytes);
        });
      } else if (entry.connections.size === 0 && entry.handle) {
        const handle = entry.handle;
        entry.handle = undefined;
        await handle.stop();
      }
      if (entry.connections.size === 0 && !entry.handle && entries.get(entry.userId) === entry)
        entries.delete(entry.userId);
    });
    entry.tail = task.catch(() => {});
    return task;
  };

  const attach = (conn: Conn): Promise<void> => {
    let entry = entries.get(conn.userId);
    if (!entry) {
      entry = { userId: conn.userId, connections: new Set(), tail: Promise.resolve() };
      entries.set(conn.userId, entry);
    }
    entry.connections.add(conn);
    userConns.set(conn.userId, entry.connections);
    return schedule(entry);
  };

  const detach = (conn: Conn): Promise<void> => {
    const entry = entries.get(conn.userId);
    if (!entry?.connections.delete(conn)) return Promise.resolve();
    if (entry.connections.size === 0) userConns.delete(conn.userId);
    return schedule(entry);
  };

  const close = async (): Promise<void> => {
    userConns.clear();
    await Promise.all(
      [...entries.values()].map((entry) => {
        entry.connections.clear();
        return schedule(entry);
      }),
    );
  };

  return { userConns, attach, detach, close };
}
