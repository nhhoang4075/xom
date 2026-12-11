# apps/collab

Hocuspocus server for the Yjs documents of whiteboards (F-COL-01) and, later, notes (spec/03 §2).

Verifies the AccessToken with the api's JWKS, checks the role in the xóm once when a connection opens, stores boards in `collab_docs`, and closes the connections of a person who leaves or is removed.

## Run

`bun run --filter @xom/collab dev`, or `bun run dev` for the whole stack. It listens on `COLLAB_PORT` (default 3003).

## Connection contract for the web

| Item | Value |
| --- | --- |
| URL | `NEXT_PUBLIC_COLLAB_URL`, locally `ws://localhost:3003` |
| Document name | `space/{spaceId}/board/{spaceItemId}` (spec/06) |
| `token` | The AccessToken (spec/05 §2) |
| Guest | Connects view only: the provider reports the `readonly` scope and the server drops its updates |
| Refusal | `onAuthenticationFailed` with a reason: `token_expired`, `unauthenticated`, `forbidden` or `doc_not_found` |

## Permissions

Checked once at connect time, not per message (decided by the project owner on 09/12/2026, issue #212):

| Who | Result |
| --- | --- |
| Owner, admin, member | Edit |
| Guest | View only: `readonly` scope, updates dropped by the server |
| Not a member, or banned | `forbidden` |
| Name is not a whiteboard of that space | `doc_not_found` |

Private zones are not checked: they are postponed (`spec/_decisions.md`, 23/10/2026). `member.left` and `member.updated` from the EventBus close that person's connections, and `space.deleted` closes every connection of the xóm; the web reconnects and gets the new scope. With `EVENT_BUS=memory` events published by the api (another process) never arrive.

## Awareness

The server decides who a cursor belongs to. In every awareness state, `user.userId` and `user.name` are replaced with the signed-in userId and the `displayName` read at connect time; the other fields (`pointer`, `button`, `selected`, colour) pass through. A connection cannot set or remove the state of a clientID owned by another connection. A new display name applies from the next connection.

## Environment

`DATABASE_URL`, `COLLAB_JWKS_URL` (required in production), `COLLAB_INSTANCE`, `EVENT_BUS` (`redis` when api and collab run apart), `COLLAB_PORT`.
