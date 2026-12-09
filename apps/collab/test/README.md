# collab tests

| File | What it checks |
| --- | --- |
| `server.test.ts` | A real server on a free port with `HocuspocusProvider` clients: refusal without authentication, sync between two clients, and the config rules. |
| `permissions.test.ts` | `boardAuthentication` with a fake `authenticate`: each refusal reaches the client with its reason, a guest connects `readonly` and its strokes are dropped. `evictMembersOnChange` with a `MemoryEventBus`: `member.left` and `member.updated` close only that person's connections in that space; `space.deleted` closes all of them. |
| `board-storage.test.ts` | Debounce numbers and the merge of two offline documents. |

No database is needed. The database side of the check is tested in `packages/services/test/collab/board-access.test.ts`.
