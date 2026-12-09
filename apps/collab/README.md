# apps/collab

Hocuspocus server for the Yjs documents of whiteboards (F-COL-01) and, later, notes (spec/03 §2).

Current state: skeleton. It refuses every connection until authentication and permission checks exist, and it stores nothing.

## Run

`bun run --filter @xom/collab dev`, or `bun run dev` for the whole stack. It listens on `COLLAB_PORT` (default 3003).

## Connection contract for the web

Planned behaviour for the following pull requests of issue #212.

| Item | Value |
| --- | --- |
| URL | `NEXT_PUBLIC_COLLAB_URL`, locally `ws://localhost:3003` |
| Document name | `space/{spaceId}/board/{spaceItemId}` (spec/06) |
| `token` | The AccessToken (spec/05 §2) |
| Guest | Connects view only: the provider reports the `readonly` scope and the server drops its updates |
| Refusal | `onAuthenticationFailed` with a reason: `token_expired`, `unauthenticated`, `forbidden` or `doc_not_found` |
