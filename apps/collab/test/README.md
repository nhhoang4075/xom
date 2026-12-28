# collab tests

| File | What it checks |
| --- | --- |
| `server.test.ts` | A real server on a free port with `HocuspocusProvider` clients: refusal without authentication, sync between two clients, and the config rules. |
| `internal-routes.test.ts` | The internal routes on a real server: 401 without or with a wrong secret and while no secret is set (no data returned), the connection count of a doc with a real provider, copy and delete reaching the store, 404 for unknown paths, and a WebSocket upgrade never reaching the routes. |
| `permissions.test.ts` | `collabAuthentication` with a fake `authenticate`: each refusal reaches the client with its reason, a guest connects `readonly` and its strokes are dropped. `evictMembersOnChange` with a `MemoryEventBus`: `member.left` and `member.updated` close only that person's connections in that space; `space.deleted` closes all of them; `meetup.updated` closes the minutes of that event only. |
| `awareness-identity.test.ts` | Real server and providers with `collabAuthentication`: a forged `userId` or `name` (member or guest) reaches others as the real identity, `pointer` passes, and one connection cannot overwrite or remove the state of another. |
| `collab-storage.test.ts` | Default and real debounce behaviour, authenticated edit timestamps and unique update IDs, replay of existing Yjs state, loading a saved board, retry after a transient save failure, flushing during shutdown, and offline merge. |
| `note-preview.test.ts` | The text preview of a note: blocks joined, marks left out, the 500 character limit, empty for an empty note and none for a board. |
| `sync-latency.test.ts` | F-COL-01 with real clients: 10 people drawing at once see every stroke within 300 ms (the largest of 90 delays), and a client that drew offline merges after reconnecting without losing a stroke. |

| `member-removal.test.ts` | Real `removeMember` from the services on a real Postgres database, a `MemoryEventBus` and `evictMembersOnChange`: a kick closes that person's whiteboard connection in under 2 s and nobody else's, and leaving closes the leaver's own. |

Only `member-removal.test.ts` needs PostgreSQL (`TEST_DATABASE_ADMIN_URL`, default `postgres://localhost:5432/postgres`, may create databases). The database side of the connect check is tested in `packages/services/test/collab/collab-connection.test.ts`.
