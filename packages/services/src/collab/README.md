# Collab use cases

| File | Exports | Responsibility |
| --- | --- | --- |
| `board-access.ts` | `authenticateBoardConnection`: the one check at connect time. Verifies the AccessToken, requires the name to be an existing board of a space that is not soft-deleted (`findBoard` filters `spaces.deleted_at`), and requires a current member of its space (not banned); the role gives `edit` or `view` through `collabAccess`. Throws `unauthenticated`, `token_expired`, `not_found` or `forbidden`. Private zones are not checked: they are postponed (`_decisions.md`, 23/10/2026). |
| `board-docs.ts` | `findBoard`, `loadBoardState`, `saveBoardState` | A board exists only when the name's item is a SpaceItem with the `whiteboard` function of the name's space. Saving upserts `collab_docs` (`created_at` stays from the first save) and then publishes one `collab.contributed` per contributor, with `zoneId` taken from the SpaceItem. `text_preview` is not written: the shape of the board inside the Yjs document is decided by the web. No permission check here. |
